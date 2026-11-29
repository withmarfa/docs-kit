/** What every helper that writes an address or a title needs to know about the site. */
export type Site = {
  /** The site's name, which follows a page's title in browser tabs: `Quickstart | Example Docs`. */
  name: string;
  /** The site's origin with no trailing slash, such as `https://docs.example.com`. */
  url: string;
};
