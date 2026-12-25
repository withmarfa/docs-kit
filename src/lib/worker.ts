import { prefersMarkdown } from './accept';
import { withoutTrailingSlash } from './canonical';

/**
 * What a docs Worker does to a request before the router sees it: each stage answers or passes it on.
 * The Worker runs ahead of the static files (`run_worker_first` in `wrangler.jsonc`), or no stage would see a prerendered page's request.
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

// The router answers `406` to an `Accept` that names no HTML or wildcard, whatever the address, so a client asking for Markdown
// at the root or a missing page would get no redirect or `404`.
function withWildcard(request: Request): Request {
  const headers = new Headers(request.headers);
  headers.set('Accept', `${headers.get('Accept') ?? ''}, */*;q=0.1`);
  return new Request(request, { headers });
}

function isHtml(response: Response): boolean {
  return (response.headers.get('Content-Type') ?? '').toLowerCase().startsWith('text/html');
}

/**
 * Redirects a read of a path with a trailing slash to the path without it (`html_handling` in `wrangler.jsonc`), keeping the query. The root keeps its slash.
 * A write passes through: a client posting to `/mcp/` would not resend its body. The redirect is absolute and built on the request's own URL, so `//example.com/` cannot send a reader to another host.
 */
export const trailingSlash: Stage = async (request, next) => {
  if (!isRead(request)) return next(request);
  const url = new URL(request.url);
  const path = withoutTrailingSlash(url.pathname);
  if (path === url.pathname) return next(request);
  url.pathname = path;
  return new Response(null, { status: 301, headers: { Location: url.toString() } });
};

/** What `markdownNegotiation` needs of the source: the helpers `createSourceHelpers` returns. */
export type MarkdownPages<Page = unknown> = {
  pageForPath(pathname: string): Page | undefined;
  markdownResponse(page: Page, headers?: HeadersInit): Promise<Response>;
};

/**
 * A page address answers with the page's Markdown copy when `Accept` ranks `text/markdown` above `text/html`, and HTML otherwise; both carry `Vary: Accept`.
 * The router's HTML not-found page also carries `Vary: Accept`, and a client asking for Markdown gets a plain `404` instead.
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

/** Serves the prerendered pages and the build's other files; an address with no file passes on to the router. */
export function staticAssets(assets: Assets | undefined): Stage {
  return async (request, next) => {
    if (assets && isRead(request)) {
      const response = await assets.fetch(request);
      if (response.status !== 404) return response;
    }
    return next(request);
  };
}

export type SearchWarmupOptions = {
  /** The addresses whose requests search the docs, without a trailing slash, such as `/mcp`. */
  paths: readonly string[];
  /** Builds the search index, such as `warm` from `createSearch`. Pass the same function on every request: it names the build. */
  start: () => Promise<unknown>;
  /** The platform's `waitUntil`, such as the one `cloudflare:workers` exports. */
  waitUntil: (promise: Promise<unknown>) => void;
};

// Keyed by the function, not the stage, so a site that makes its stages for each request still shares one build per isolate.
const started = new WeakSet<object>();

/**
 * Builds the search index in the background on the first request to one of `paths`, so it finishes building when the reader who started it leaves. Put it after the rate limit in `before`.
 * It builds once per isolate, and again on the next request if the build failed. It never delays or changes a response, ignores `OPTIONS`, and does nothing for another address.
 */
export function searchWarmup({ paths, start, waitUntil }: SearchWarmupOptions): Stage {
  const addresses = new Set(paths.map(withoutTrailingSlash));
  return (request, next) => {
    if (request.method !== 'OPTIONS' && !started.has(start) && addresses.has(withoutTrailingSlash(new URL(request.url).pathname))) {
      started.add(start);
      try {
        waitUntil(
          Promise.resolve()
            .then(() => start())
            .then(
              () => undefined,
              () => void started.delete(start),
            ),
        );
      } catch {
        started.delete(start);
      }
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
  /** The site's own stages, outermost first, such as rate limiting. They run before the slash redirect. */
  before?: Stage[];
};

/** Runs the slash redirect before negotiation, so neither answer is served at a second address. */
export function createWorkerHandler<Page>({ assets, app, pages, before = [] }: WorkerOptions<Page>): Next {
  return compose([...before, trailingSlash, markdownNegotiation(pages), staticAssets(assets)], app);
}
