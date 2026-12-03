import { canonicalUrl } from './canonical';
import type { Site } from './site';

type PageHeadData = { title: string; headTitle?: string; description: string; url: string; markdownUrl: string };

/**
 * A page's name in browser tabs, search results and link previews: its `headTitle`, else its title, then the site name.
 * The suffix is skipped only when the name already starts with the site name as a whole word: "InkKitEditor" on a site called "InkKit" still gets it.
 */
export function headTitle(
  site: Pick<Site, 'name'>,
  data: Pick<PageHeadData, 'title' | 'headTitle'>,
): { title: string; ogTitle: string } {
  const ogTitle = data.headTitle ?? data.title;
  const leads = new RegExp(`^${site.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'u').test(ogTitle);
  return { ogTitle, title: leads ? ogTitle : `${ogTitle} | ${site.name}` };
}

/**
 * The head of a page: title, description (backticks dropped from Markdown), the canonical link and `og:url`, and an alternate link to its Markdown copy.
 * These override the title and description of the root route, which sets the share image and the other Open Graph tags.
 */
export function pageHead(site: Site, data: PageHeadData | undefined) {
  if (!data) return { meta: [], links: [] };
  const description = data.description.replace(/`/g, '');
  const url = canonicalUrl(site.url, data.url);
  const { title, ogTitle } = headTitle(site, data);
  return {
    meta: [
      { title },
      ...(description
        ? [
            { name: 'description', content: description },
            { property: 'og:description', content: description },
          ]
        : []),
      { property: 'og:title', content: ogTitle },
      { property: 'og:url', content: url },
    ],
    links: [
      { rel: 'canonical', href: url },
      { rel: 'alternate', type: 'text/markdown', href: data.markdownUrl },
    ],
  };
}
