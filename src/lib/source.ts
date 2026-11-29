import type * as PageTree from 'fumadocs-core/page-tree';

/** The part of a Fumadocs page these helpers read. The loader's own pages have it, and a test can build one. */
export interface SourcePage {
  url: string;
  slugs: string[];
  /** The key of the source the page came from, such as `docs` or `openapi`. */
  type?: string;
  data: { title?: string; description?: string };
}

/** The part of a Fumadocs `loader()` result these helpers read. */
export interface DocsSource {
  getPage(slugs: string[]): SourcePage | undefined;
  getPages(): SourcePage[];
  getPageTree(): PageTree.Root;
}

type PageOf<S extends DocsSource> = ReturnType<S['getPages']>[number];

export interface SourceHelpersOptions<S extends DocsSource> {
  /**
   * Where the docs live: the loader's `baseUrl`. Empty, the default, is the
   * site root, with no URL prefix. Markdown copies are served under it.
   */
  docsRoute?: string;
  /** Changes a page's Markdown before it is served, such as removing links to pages that no longer exist. */
  transformText?: (page: PageOf<S>, text: string) => string;
  /** Lines written between the page's description and its body, ending in a blank line, such as a type's identifier. */
  preamble?: (page: PageOf<S>) => string;
  /** Whether `llms-full.txt` holds a page. Defaults to every page that has Markdown of its own. */
  inLlmsFull?: (page: PageOf<S>) => boolean;
}

/**
 * Everything a site does with its Fumadocs `source` that is not the source
 * itself: the addresses of the Markdown copies, the copies themselves, the page
 * a request path names, and the `llms-full.txt` text. A site calls this once,
 * next to its `loader()`, and exports what it needs.
 *
 * A page "has Markdown" when its data carries `getText`. A generated page, such
 * as an API operation, has none: its copy is its title and description.
 */
export function createSourceHelpers<S extends DocsSource>(source: S, options: SourceHelpersOptions<S> = {}) {
  type Page = PageOf<S>;
  const docsRoute = options.docsRoute ?? '';

  /** The slugs a Markdown path names: the segments with the `.md` removed, and `index` for the landing page. */
  function markdownPathToSlugs(segments: string[]): string[] {
    if (segments.length === 0) return [];
    const out = [...segments];
    out[out.length - 1] = out[out.length - 1].replace(/\.md$/, '');
    if (out.length === 1 && out[0] === 'index') out.pop();
    return out;
  }

  /**
   * The page a name reads as, for the Markdown copy and the docs tools: the page
   * at that path, or, for a single name such as `connect-your-agent` that is no
   * path, the page whose address ends in it. Where several end in it, the one
   * nearest the root wins; two at the same depth find neither, so a lookup never
   * guesses. A page's own address is unchanged and the HTML site has no alias.
   */
  function findPage(slugs: string[]): Page | undefined {
    const exact = source.getPage(slugs) as Page | undefined;
    if (exact || slugs.length !== 1) return exact;
    const ending = source.getPages().filter((page) => page.slugs.at(-1) === slugs[0]);
    const nearest = Math.min(...ending.map((page) => page.slugs.length));
    const nearestPages = ending.filter((page) => page.slugs.length === nearest);
    return nearestPages.length === 1 ? (nearestPages[0] as Page) : undefined;
  }

  /** The path of a page's Markdown copy: `/quickstart.md`, and `/index.md` for the landing page. */
  function slugsToMarkdownPath(slugs: string[]) {
    const segments = [...slugs];
    if (segments.length === 0) segments.push('index.md');
    else segments[segments.length - 1] += '.md';
    return { segments, url: `${docsRoute}/${segments.join('/')}` };
  }

  function hasMarkdown(page: SourcePage): boolean {
    return 'getText' in page.data;
  }

  /** A page as Markdown: its title and address, its description, then its body. */
  async function getLLMText(page: Page): Promise<string> {
    const data = page.data as { title?: string; description?: string; getText?: (kind: 'processed') => Promise<string> };
    // A generated page is virtual and carries no source Markdown.
    const text = data.getText ? await data.getText('processed') : (data.description ?? '');
    const body = options.transformText ? options.transformText(page, text) : text;
    const lead = data.getText && data.description ? `${data.description}\n\n` : '';
    return `# ${data.title} (${page.url})\n\n${lead}${options.preamble?.(page) ?? ''}${body}`;
  }

  /** The Markdown copy of a page as a response: the one body `<page>.md` and a page address that asks for Markdown both serve. */
  async function markdownResponse(page: Page, headers: HeadersInit = {}): Promise<Response> {
    return new Response(await getLLMText(page), { headers: { 'Content-Type': 'text/markdown', ...headers } });
  }

  /**
   * The page a request path addresses, with or without one trailing slash, or
   * `undefined` for a `.md` copy and anything that is not a page. `/` is the
   * landing page. An empty segment or a bad percent-encoding names no page.
   */
  function pageForPath(pathname: string): Page | undefined {
    if (pathname === '/') return source.getPage([]) as Page | undefined;
    const segments = pathname.replace(/^\//, '').replace(/\/$/, '').split('/');
    if (segments.some((segment) => segment === '')) return undefined;
    try {
      return source.getPage(segments.map(decodeURIComponent)) as Page | undefined;
    } catch {
      return undefined;
    }
  }

  const inLlmsFull = options.inLlmsFull ?? ((page: Page) => hasMarkdown(page));

  /** Page addresses in sidebar order: each tab, then its folders' landing pages and pages as they appear. */
  function sidebarOrder(): Map<string, number> {
    const order = new Map<string, number>();
    const add = (url: string) => {
      if (!order.has(url)) order.set(url, order.size);
    };
    const walk = (nodes: PageTree.Node[]) => {
      for (const node of nodes) {
        if (node.type === 'page') add(node.url);
        else if (node.type === 'folder') {
          if (node.index) add(node.index.url);
          walk(node.children);
        }
      }
    };
    walk(source.getPageTree().children);
    return order;
  }

  /** The pages `llms-full.txt` holds, in the sidebar's order, as one text; a page outside the tree goes last. */
  async function getLlmsFullText(): Promise<string> {
    const order = sidebarOrder();
    const rank = (page: Page) => order.get(page.url) ?? Number.MAX_SAFE_INTEGER;
    const pages = (source.getPages() as Page[]).filter(inLlmsFull).sort((a, b) => rank(a) - rank(b));
    return (await Promise.all(pages.map(getLLMText))).join('\n\n');
  }

  return {
    markdownPathToSlugs,
    findPage,
    slugsToMarkdownPath,
    hasMarkdown,
    getLLMText,
    markdownResponse,
    pageForPath,
    inLlmsFull,
    getLlmsFullText,
  };
}

export type SourceHelpers<S extends DocsSource = DocsSource> = ReturnType<typeof createSourceHelpers<S>>;
