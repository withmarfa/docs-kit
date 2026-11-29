import type * as PageTree from 'fumadocs-core/page-tree';
import type { DocsSource, SourcePage } from './source';
import { trimTrailingSlashes } from './canonical';

export interface IndexOptions {
  source: DocsSource;
  /** The site's origin with no trailing slash. It makes the `llms.txt` links absolute. */
  siteUrl: string;
  /** The path of a page's Markdown copy, from `createSourceHelpers`. */
  slugsToMarkdownPath: (slugs: string[]) => { url: string };
  /** Whether a page has Markdown of its own, from `createSourceHelpers`. */
  hasMarkdown: (page: SourcePage) => boolean;
  /** Reshapes the page tree before it is listed, such as putting an API reference's groups in the description's order. */
  transformTree?: (tree: PageTree.Root) => PageTree.Root;
  /** A folder to list as a group of its own, under a `###` heading, instead of nested under its neighbours. */
  isGroupFolder?: (node: PageTree.Node) => node is PageTree.Folder;
}

/**
 * The two indexes of the docs, read from the page tree so they have the same
 * tabs, groups and order as the sidebar. Each tab is an H2, each sidebar group
 * an H3, and each page a Markdown link. The site writes the lines above the
 * list, since they say what the site is.
 *
 * - `docsMap(header)` is `/docs-map.md`: for agents that want one fetch with
 *   every page and its address. Every link goes to the HTML page.
 * - `llmsTxt(header)` is `/llms.txt` in the llmstxt.org shape. A page with
 *   Markdown links to its Markdown copy, as an absolute address. A generated
 *   page links to its HTML page, because its copy holds only a title and a
 *   description.
 */
export function createIndexBuilders(options: IndexOptions) {
  const { source, siteUrl, slugsToMarkdownPath, hasMarkdown } = options;
  const origin = trimTrailingSlashes(siteUrl);

  function buildIndex(header: string[], link: (url: string, page: SourcePage | undefined) => string): string {
    const pages = new Map(source.getPages().map((page) => [page.url, page]));
    const lines: string[] = [...header];

    const text = (name: PageTree.Node['name']) => (typeof name === 'string' ? name : '');

    const pageLine = (node: PageTree.Item) => {
      const page = pages.get(node.url);
      const title = page?.data.title ?? text(node.name);
      const description = page?.data.description;
      return `- [${title}](${link(node.url, page)})${description ? `: ${description}` : ''}`;
    };

    // Pages under a heading. A folder with a landing page is that page with the
    // folder's pages nested under it, and a folder without one is a label with its
    // pages nested under it.
    const walk = (nodes: PageTree.Node[], out: string[], indent = '') => {
      for (const node of nodes) {
        if (node.type === 'page') out.push(indent + pageLine(node));
        else if (node.type === 'folder') {
          if (node.index) {
            out.push(indent + pageLine(node.index));
            walk(node.children, out, `${indent}  `);
          } else {
            out.push(`${indent}- ${text(node.name)}`);
            walk(node.children, out, `${indent}  `);
          }
        }
      }
    };

    const tree = options.transformTree ? options.transformTree(source.getPageTree()) : source.getPageTree();
    for (const tab of tree.children) {
      if (tab.type !== 'folder') continue;
      lines.push(`## ${text(tab.name)}`, '');

      let group: string[] = [];
      const flush = () => {
        if (group.length > 0) lines.push(...group, '');
        group = [];
      };
      if (tab.index) group.push(pageLine(tab.index));
      for (const node of tab.children) {
        if (node.type === 'separator') {
          flush();
          if (node.name) lines.push(`### ${text(node.name)}`, '');
        } else if (options.isGroupFolder?.(node)) {
          flush();
          lines.push(`### ${text(node.name)}`, '');
          walk(node.children, group);
          flush();
        } else {
          walk([node], group);
        }
      }
      flush();
    }

    return lines.join('\n');
  }

  return {
    docsMap: (header: string[]) => buildIndex(header, (url) => url),
    llmsTxt: (header: string[]) =>
      buildIndex(header, (url, page) => {
        if (!url.startsWith('/')) return url;
        return page && hasMarkdown(page) ? `${origin}${slugsToMarkdownPath(page.slugs).url}` : `${origin}${url}`;
      }),
  };
}
