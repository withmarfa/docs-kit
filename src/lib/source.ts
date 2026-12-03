import type * as PageTree from 'fumadocs-core/page-tree';

export interface SourcePage {
  url: string;
  slugs: string[];
  /** The key of the source the page came from, such as `docs` or `openapi`. */
  type?: string;
  data: { title?: string; description?: string };
}

export interface DocsSource {
  getPage(slugs: string[]): SourcePage | undefined;
  getPages(): SourcePage[];
  getPageTree(): PageTree.Root;
}

type PageOf<S extends DocsSource> = ReturnType<S['getPages']>[number];

export interface SourceHelpersOptions<S extends DocsSource> {
  /** The loader's `baseUrl`, under which Markdown copies are served. Empty, the default, is the site root. */
  docsRoute?: string;
  /** Changes a page's Markdown before it is served, such as removing links to pages that no longer exist. */
  transformText?: (page: PageOf<S>, text: string) => string;
  /** Lines written between the page's description and its body, ending in a blank line, such as a type's identifier. */
  preamble?: (page: PageOf<S>) => string;
  /** Whether `llms-full.txt` holds a page. Defaults to every page that has Markdown of its own. */
  inLlmsFull?: (page: PageOf<S>) => boolean;
}

/**
 * The Markdown copies, the page a request path names and the `llms-full.txt` text, for a Fumadocs `source`. Call it once, next to the `loader()`.
 * A page "has Markdown" when its data carries `getText`; a generated page, such as an API operation, has none, and its copy is its title and description.
 */
export function createSourceHelpers<S extends DocsSource>(source: S, options: SourceHelpersOptions<S> = {}) {
  type Page = PageOf<S>;
  const docsRoute = options.docsRoute ?? '';

  function markdownPathToSlugs(segments: string[]): string[] {
    if (segments.length === 0) return [];
    const out = [...segments];
    out[out.length - 1] = out[out.length - 1].replace(/\.md$/, '');
    if (out.length === 1 && out[0] === 'index') out.pop();
    return out;
  }

  // A single name such as `connect-your-agent` finds the page whose address ends in it, the nearest the root first; two at the same depth find neither, so a lookup never guesses.

  function findPage(slugs: string[]): Page | undefined {
    const exact = source.getPage(slugs) as Page | undefined;
    if (exact || slugs.length !== 1) return exact;
    const ending = source.getPages().filter((page) => page.slugs.at(-1) === slugs[0]);
    const nearest = Math.min(...ending.map((page) => page.slugs.length));
    const nearestPages = ending.filter((page) => page.slugs.length === nearest);
    return nearestPages.length === 1 ? (nearestPages[0] as Page) : undefined;
  }

  function slugsToMarkdownPath(slugs: string[]) {
    const segments = [...slugs];
    if (segments.length === 0) segments.push('index.md');
    else segments[segments.length - 1] += '.md';
    return { segments, url: `${docsRoute}/${segments.join('/')}` };
  }

  function hasMarkdown(page: SourcePage): boolean {
    return 'getText' in page.data;
  }

  async function getLLMText(page: Page): Promise<string> {
    const data = page.data as { title?: string; description?: string; getText?: (kind: 'processed') => Promise<string> };
    const text = data.getText ? await data.getText('processed') : (data.description ?? '');
    const body = options.transformText ? options.transformText(page, text) : text;
    const lead = data.getText && data.description ? `${data.description}\n\n` : '';
    return `# ${data.title} (${page.url})\n\n${lead}${options.preamble?.(page) ?? ''}${body}`;
  }

  async function markdownResponse(page: Page, headers: HeadersInit = {}): Promise<Response> {
    return new Response(await getLLMText(page), { headers: { 'Content-Type': 'text/markdown', ...headers } });
  }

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
