/**
 * The text without its trailing slashes. A scan from the end, since a pattern
 * that trims them can run slowly on a long run of slashes.
 */
export function trimTrailingSlashes(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 47) end--;
  return text.slice(0, end);
}

/** A path without its trailing slashes. The root stays `/`. */
export function withoutTrailingSlash(pathname: string): string {
  return trimTrailingSlashes(pathname) || '/';
}

/**
 * The address search engines and link previews are given for a page path, on
 * the site's own origin. A Worker also answers on other hosts, such as a
 * preview, which must not become the canonical address.
 */
export function canonicalUrl(siteUrl: string, pathname: string): string {
  return `${trimTrailingSlashes(siteUrl)}${withoutTrailingSlash(pathname)}`;
}
