import { canonicalUrl, trimTrailingSlashes } from './canonical';

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// No `lastmod`: CI checks out one commit, so git cannot say when a page last changed, and a wrong date is worse than none.

export function sitemapXml(siteUrl: string, paths: string[]): string {
  const urls = [...new Set(paths.map((path) => canonicalUrl(siteUrl, path)))].sort();
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n');
}

export function buildSitemap(siteUrl: string, source: { getPages(): { url: string }[] }): string {
  return sitemapXml(
    siteUrl,
    source.getPages().map((page) => page.url),
  );
}

export function robotsTxt(siteUrl: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${trimTrailingSlashes(siteUrl)}/sitemap.xml\n`;
}
