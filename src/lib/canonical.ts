/** A path without its trailing slashes. The root stays `/`. */
export function withoutTrailingSlash(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

/**
 * The address search engines and link previews are given for a page path, on
 * the site's own origin. A Worker also answers on other hosts, such as a
 * preview, which must not become the canonical address.
 */
export function canonicalUrl(siteUrl: string, pathname: string): string {
  return `${siteUrl.replace(/\/+$/, '')}${withoutTrailingSlash(pathname)}`;
}
