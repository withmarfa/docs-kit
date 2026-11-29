import { prefersMarkdown } from './accept';
import { withoutTrailingSlash } from './canonical';

/**
 * What a docs Worker does to a request before the router sees it.
 *
 * Each stage either answers or passes the request on, so a stage added later
 * needs one line in `createWorkerHandler` and no edit to another. The Worker
 * runs ahead of the static files for every address but the build's own assets
 * (`run_worker_first` in `wrangler.jsonc`), which is what lets a stage see a
 * request for a prerendered page at all.
 */
export type Next = (request: Request) => Promise<Response>;
export type Stage = (request: Request, next: Next) => Promise<Response>;
export type Assets = { fetch(request: Request): Promise<Response> };

/** Runs the stages in order, the first outermost, with `app` behind the last. */
export function compose(stages: Stage[], app: Next): Next {
  return stages.reduceRight<Next>((next, stage) => (request) => stage(request, next), app);
}

function isRead(request: Request): boolean {
  return request.method === 'GET' || request.method === 'HEAD';
}

function withVaryAccept(response: Response): Response {
  const vary = response.headers.get('Vary') ?? '';
  if (/(^|,)\s*(accept|\*)\s*(,|$)/i.test(vary)) return response;
  const copy = new Response(response.body, response);
  copy.headers.append('Vary', 'Accept');
  return copy;
}

/**
 * The router answers a request whose `Accept` names no HTML or wildcard with
 * `406`, whatever the address. A client that wants Markdown and asks for the
 * root or a missing page should get the redirect or a `404`, so the router sees
 * a wildcard behind the Markdown it asked for.
 */
function withWildcard(request: Request): Request {
  const headers = new Headers(request.headers);
  headers.set('Accept', `${headers.get('Accept') ?? ''}, */*;q=0.1`);
  return new Request(request, { headers });
}

function isHtml(response: Response): boolean {
  return (response.headers.get('Content-Type') ?? '').toLowerCase().startsWith('text/html');
}

/**
 * One address for each page: its path without a trailing slash, which the
 * files answer directly (`html_handling` in `wrangler.jsonc`). A read of any
 * other path that ends in a slash is sent there with a permanent redirect that
 * keeps the query, so search engines index one address and an old link still
 * lands. The root keeps its slash. A write passes through, because a client
 * posting to `/mcp/` would not resend its body to a new address. The redirect
 * is absolute and built on the request's own URL, so a path such as
 * `//example.com/` cannot send a reader to another host.
 */
export const trailingSlash: Stage = async (request, next) => {
  if (!isRead(request)) return next(request);
  const url = new URL(request.url);
  const path = withoutTrailingSlash(url.pathname);
  if (path === url.pathname) return next(request);
  url.pathname = path;
  return new Response(null, { status: 301, headers: { Location: url.toString() } });
};

/** What `markdownNegotiation` needs of the site's source: the helpers `createSourceHelpers` returns. */
export type MarkdownPages<Page = unknown> = {
  pageForPath(pathname: string): Page | undefined;
  markdownResponse(page: Page, headers?: HeadersInit): Promise<Response>;
};

/**
 * A page address answers with the page's Markdown copy when `Accept` ranks
 * `text/markdown` above `text/html`, and with HTML otherwise. Either answer
 * carries `Vary: Accept`, so a cache keeps the two forms apart.
 *
 * Any other address passes through, except that the router's HTML not-found
 * page, which differs by `Accept`, carries `Vary: Accept`, and a client asking
 * for Markdown gets a plain `404` in its place, as a `.md` address that is not
 * a page does.
 */
export function markdownNegotiation<Page>(pages: MarkdownPages<Page>): Stage {
  return async (request, next) => {
    if (!isRead(request)) return next(request);

    const wantsMarkdown = prefersMarkdown(request.headers.get('Accept'));
    const page = pages.pageForPath(new URL(request.url).pathname);

    if (page && wantsMarkdown) {
      const response = await pages.markdownResponse(page, { Vary: 'Accept' });
      return request.method === 'HEAD' ? new Response(null, response) : response;
    }
    if (page) return withVaryAccept(await next(request));

    const response = await next(wantsMarkdown ? withWildcard(request) : request);
    if (response.status !== 404 || !isHtml(response)) return response;
    if (!wantsMarkdown) return withVaryAccept(response);
    return new Response(request.method === 'HEAD' ? null : 'No such page.\n', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', Vary: 'Accept' },
    });
  };
}

/**
 * The prerendered pages and the build's other files. With the Worker running
 * first, nothing else serves them. An address with no file passes on to the
 * router, which answers the Worker routes and the not-found page.
 */
export function staticAssets(assets: Assets | undefined): Stage {
  return async (request, next) => {
    if (assets && isRead(request)) {
      const response = await assets.fetch(request);
      if (response.status !== 404) return response;
    }
    return next(request);
  };
}

export type WorkerOptions<Page = unknown> = {
  assets?: Assets;
  /** The router, which answers what no stage did. */
  app: Next;
  /** The site's pages, for Markdown negotiation. */
  pages: MarkdownPages<Page>;
  /**
   * The site's own stages, outermost first, such as counting agent reads and
   * rate limiting. They run before the slash redirect, so a refused client costs
   * the Worker nothing more.
   */
  before?: Stage[];
};

/**
 * The slash redirect runs before negotiation, so neither form of answer is
 * served at a second address. A site's own stages go ahead of both.
 */
export function createWorkerHandler<Page>({ assets, app, pages, before = [] }: WorkerOptions<Page>): Next {
  return compose([...before, trailingSlash, markdownNegotiation(pages), staticAssets(assets)], app);
}
