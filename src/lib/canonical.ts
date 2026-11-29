/**
 * A string without its trailing slashes. A loop rather than `/\/+$/`, which
 * backtracks over a long run of slashes followed by anything else, and a
 * request path is client input.
 */
export function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value.charCodeAt(end - 1) === 47) end--;
  return value.slice(0, end);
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
