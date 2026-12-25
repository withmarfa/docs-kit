import { describe, expect, it } from 'vitest';
import { fakeSource } from '../test/fake-source';
import { createSourceHelpers } from './source';
import { createWorkerHandler, searchWarmup, type Next } from './worker';

const HOST = 'https://docs.example';
const source = fakeSource();
const pages = createSourceHelpers(source);
const { getLLMText, markdownResponse } = pages;
const page = source.getPage(['quickstart'])!;
const landing = source.getPage([])!;

// Files hold each page without a slash and redirect the slash form (`html_handling` in `wrangler.jsonc`).
const files = (request: Request) => {
  const { pathname } = new URL(request.url);
  if (pathname === '/') {
    return Promise.resolve(new Response('<html>landing</html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  }
  if (pathname === '/quickstart') {
    return Promise.resolve(new Response('<html>quickstart</html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  }
  if (pathname === '/quickstart/') {
    return Promise.resolve(new Response(null, { status: 307, headers: { Location: '/quickstart' } }));
  }
  if (pathname === '/favicon.svg') {
    return Promise.resolve(new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }));
  }
  return Promise.resolve(new Response('Not found', { status: 404 }));
};

// The router answers 406 to an `Accept` with no HTML or wildcard, renders the HTML not-found page for an unknown address, and answers a Worker route with JSON whatever the header.
const seen: Request[] = [];
const app: Next = (request) => {
  seen.push(request);
  const { pathname } = new URL(request.url);
  if (pathname === '/version.json') {
    return Promise.resolve(new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
  }
  if (pathname === '/api/docs/missing') {
    return Promise.resolve(new Response('{"error":"not_found"}', { status: 404, headers: { 'Content-Type': 'application/json' } }));
  }
  if (!/(^|,)\s*(\*\/\*|text\/html)/.test(request.headers.get('Accept') ?? '*/*')) {
    return Promise.resolve(Response.json({ error: 'Only HTML requests are supported here' }, { status: 406 }));
  }
  return Promise.resolve(new Response('<html>not found</html>', { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
};

const handle = createWorkerHandler({ assets: { fetch: files }, app, pages });

function get(path: string, accept?: string, method = 'GET') {
  return handle(new Request(`${HOST}${path}`, { method, headers: accept ? { Accept: accept } : {} }));
}

describe('an address with a trailing slash', () => {
  it.each([
    ['/quickstart/', '/quickstart'],
    ['/run/deploy/', '/run/deploy'],
    ['/quickstart//', '/quickstart'],
    ['/quickstart/?q=1', '/quickstart?q=1'],
    ['/no-such-page/', '/no-such-page'],
  ])('sends %s to %s with a permanent redirect', async (from, to) => {
    for (const accept of ['text/html', 'text/markdown']) {
      seen.length = 0;
      const res = await get(from, accept);
      expect(res.status).toBe(301);
      expect(res.headers.get('Location')).toBe(`${HOST}${to}`);
      expect(seen).toHaveLength(0);
    }
  });

  it('answers HEAD with the same redirect', async () => {
    const res = await get('/quickstart/', undefined, 'HEAD');
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${HOST}/quickstart`);
  });

  it('keeps a path that starts with slashes on this host', async () => {
    const res = await get('//evil.example/', 'text/html');
    expect(res.status).toBe(301);
    expect(new URL(res.headers.get('Location')!).host).toBe(new URL(HOST).host);
  });

  it('leaves the root alone', async () => {
    const res = await get('/', 'text/html');
    expect(res.status).toBe(200);
    expect(res.headers.get('Location')).toBeNull();
  });

  it('passes a write through, so a client posting to /mcp/ is not redirected', async () => {
    seen.length = 0;
    await handle(new Request(`${HOST}/mcp/`, { method: 'POST' }));
    expect(seen.map((request) => new URL(request.url).pathname)).toEqual(['/mcp/']);
  });
});

describe('a page address that prefers Markdown', () => {
  it('answers the page\'s .md copy', async () => {
    const res = await get('/quickstart', 'text/markdown');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/markdown');
    expect(res.headers.get('Vary')).toBe('Accept');
    expect(await res.text()).toBe(await getLLMText(page));
  });

  it('answers what the .md address answers', async () => {
    const copy = await markdownResponse(page);
    const res = await get('/quickstart', 'text/markdown');
    expect(res.headers.get('Content-Type')).toBe(copy.headers.get('Content-Type'));
    expect(await res.text()).toBe(await copy.text());
  });

  it('answers an API operation page with its copy', async () => {
    const res = await get('/reference/api/items/getItem', 'text/markdown, text/html, */*');
    expect(res.headers.get('Content-Type')).toBe('text/markdown');
    expect(await res.text()).toContain('# ');
  });

  it('answers HEAD with the headers and no body', async () => {
    const res = await get('/quickstart', 'text/markdown', 'HEAD');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/markdown');
    expect(res.headers.get('Vary')).toBe('Accept');
    expect(await res.text()).toBe('');
  });
});

describe('a page address that prefers HTML', () => {
  it.each([
    ['text/html'],
    ['text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'],
    ['*/*'],
    [undefined],
  ])('answers the file with Vary: Accept for Accept %s', async (accept) => {
    const res = await get('/quickstart', accept);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('Vary')).toBe('Accept');
    expect(await res.text()).toBe('<html>quickstart</html>');
  });

  it('does not add Accept to a Vary that already names it', async () => {
    const varied = createWorkerHandler({
      assets: { fetch: async () => new Response('x', { headers: { Vary: 'accept-encoding, Accept' } }) },
      app,
      pages,
    });
    const res = await varied(new Request(`${HOST}/quickstart`));
    expect(res.headers.get('Vary')).toBe('accept-encoding, Accept');
  });
});

describe('an address that is not a page', () => {
  it('answers 404 as plain text to a client that prefers Markdown', async () => {
    for (const path of ['/no-such-page', '/no-such-page/deeper']) {
      const res = await get(path, 'text/markdown');
      expect(res.status).toBe(404);
      expect(res.headers.get('Content-Type')).toContain('text/plain');
      expect(res.headers.get('Vary')).toBe('Accept');
      expect(await res.text()).toBe('No such page.\n');
    }
  });

  it('answers HEAD 404 with no body', async () => {
    const res = await get('/no-such-page', 'text/markdown', 'HEAD');
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('');
  });

  it('leaves the HTML not-found page to a browser', async () => {
    const res = await get('/no-such-page', 'text/html');
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toContain('text/html');
    expect(res.headers.get('Vary')).toBe('Accept');
  });

  it('answers the landing page\'s .md copy at the root', async () => {
    const res = await get('/', 'text/markdown');
    expect(res.status).toBe(200);
    expect(res.headers.get('Vary')).toBe('Accept');
    expect(await res.text()).toBe(await getLLMText(landing));
  });

  it('serves the landing page\'s HTML at the root to a browser', async () => {
    const res = await get('/', 'text/html');
    expect(res.status).toBe(200);
    expect(res.headers.get('Vary')).toBe('Accept');
    expect(await res.text()).toBe('<html>landing</html>');
  });

  it('leaves a Worker route alone, including its own 404', async () => {
    expect((await get('/version.json', 'text/markdown')).headers.get('Content-Type')).toBe('application/json');
    const missing = await get('/api/docs/missing', 'text/markdown');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('Content-Type')).toBe('application/json');
  });

  it.each(['/quickstart.md', '/llms.txt', '/docs-map.md', '/mcp', '/api/docs/topics', '/index.md'])(
    'passes %s to the router',
    async (path) => {
      seen.length = 0;
      await get(path, 'text/markdown');
      expect(seen.map((request) => new URL(request.url).pathname)).toEqual([path]);
    },
  );

  it('serves a static file whatever the Accept header says', async () => {
    const res = await get('/favicon.svg', 'text/markdown');
    expect(res.headers.get('Content-Type')).toBe('image/svg+xml');
    expect(res.headers.get('Vary')).toBeNull();
  });
});

describe('a request that is not a read', () => {
  it('goes to the router without a file lookup', async () => {
    seen.length = 0;
    const res = await handle(new Request(`${HOST}/quickstart`, { method: 'POST', headers: { Accept: 'text/markdown' } }));
    expect(res.status).toBe(406);
    expect(seen).toHaveLength(1);
  });
});

describe('without an assets binding', () => {
  it('passes every request to the router and still negotiates', async () => {
    const bare = createWorkerHandler({ app, pages });
    const md = await bare(new Request(`${HOST}/quickstart`, { headers: { Accept: 'text/markdown' } }));
    expect(md.headers.get('Content-Type')).toBe('text/markdown');
    const html = await bare(new Request(`${HOST}/quickstart`, { headers: { Accept: 'text/html' } }));
    expect(html.status).toBe(404);
  });
});

describe('the site\'s own stages', () => {
  it('run first, ahead of the slash redirect, and can refuse a request', async () => {
    const calls: string[] = [];
    const guarded = createWorkerHandler({
      assets: { fetch: files },
      app,
      pages,
      before: [
        async (request, next) => {
          calls.push(new URL(request.url).pathname);
          if (new URL(request.url).pathname.startsWith('/blocked')) return new Response('no', { status: 429 });
          return next(request);
        },
      ],
    });
    expect((await guarded(new Request(`${HOST}/blocked/`))).status).toBe(429);
    expect((await guarded(new Request(`${HOST}/quickstart/`))).status).toBe(301);
    expect((await guarded(new Request(`${HOST}/quickstart`))).status).toBe(200);
    expect(calls).toEqual(['/blocked/', '/quickstart/', '/quickstart']);
  });
});

describe('the search warmup stage', () => {
  const PATHS = ['/mcp', '/api/docs/search', '/api/search'];

  function rig(start: () => Promise<unknown>, options: { waitUntil?: (promise: Promise<unknown>) => void } = {}) {
    const handed: Promise<unknown>[] = [];
    const passed: string[] = [];
    const stage = searchWarmup({
      paths: PATHS,
      start,
      waitUntil: options.waitUntil ?? ((promise) => void handed.push(promise)),
    });
    const through = (path: string, method = 'GET') =>
      stage(new Request(`${HOST}${path}`, { method }), async (request) => {
        passed.push(new URL(request.url).pathname);
        return new Response('answered');
      });
    return { through, handed, passed };
  }

  const never = () => new Promise<void>(() => {});

  it.each(PATHS)('starts the build on the first request to %s and hands its promise to waitUntil', async (path) => {
    let calls = 0;
    const { through, handed } = rig(() => {
      calls += 1;
      return Promise.resolve();
    });
    const res = await through(path);
    expect(await res.text()).toBe('answered');
    expect(handed).toHaveLength(1);
    await handed[0];
    expect(calls).toBe(1);
  });

  it('passes the request on without waiting for the build', async () => {
    const { through, passed } = rig(never);
    const res = await through('/mcp', 'POST');
    expect(res.status).toBe(200);
    expect(passed).toEqual(['/mcp']);
  });

  it('starts the build once, whatever the address, while it runs and after it is built', async () => {
    let calls = 0;
    let finish!: () => void;
    const { through, handed } = rig(() => {
      calls += 1;
      return new Promise<void>((resolve) => (finish = resolve));
    });
    await through('/mcp', 'POST');
    await through('/api/search');
    await through('/api/docs/search');
    finish();
    await handed[0];
    await through('/api/search');
    expect(calls).toBe(1);
    expect(handed).toHaveLength(1);
  });

  it('keeps one build for every stage made with the same start function', async () => {
    let calls = 0;
    const start = () => {
      calls += 1;
      return Promise.resolve();
    };
    const first = rig(start);
    const second = rig(start);
    await first.through('/mcp', 'POST');
    await second.through('/mcp', 'POST');
    expect(calls).toBe(1);
    expect(second.handed).toHaveLength(0);
  });

  it('starts the build again on the next request when it failed, and never hands waitUntil a rejection', async () => {
    let calls = 0;
    const { through, handed } = rig(() => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error('not ready')) : Promise.resolve();
    });
    expect((await through('/api/search')).status).toBe(200);
    await expect(handed[0]).resolves.toBeUndefined();
    expect((await through('/api/search')).status).toBe(200);
    await handed[1];
    await through('/api/search');
    expect(calls).toBe(2);
    expect(handed).toHaveLength(2);
  });

  it('answers as usual when start throws at once or waitUntil throws', async () => {
    const throwing = rig(() => {
      throw new Error('at once');
    });
    expect((await throwing.through('/mcp', 'POST')).status).toBe(200);
    await throwing.handed[0];
    const refusing = rig(never, {
      waitUntil: () => {
        throw new Error('no request in scope');
      },
    });
    expect((await refusing.through('/mcp', 'POST')).status).toBe(200);
    expect(refusing.passed).toEqual(['/mcp']);
  });

  it('starts nothing for another address, and a slash on a listed address is the same address', async () => {
    let calls = 0;
    const { through, handed } = rig(() => {
      calls += 1;
      return Promise.resolve();
    });
    for (const path of ['/', '/quickstart', '/api/docs/topics', '/api/searching', '/mcp/extra']) await through(path);
    expect(calls).toBe(0);
    expect(handed).toHaveLength(0);
    await through('/mcp/', 'POST');
    expect(handed).toHaveLength(1);
  });

  it('ignores OPTIONS, and the build it did not start is left for the next request', async () => {
    let calls = 0;
    const { through, handed } = rig(() => {
      calls += 1;
      return Promise.resolve();
    });
    expect((await through('/mcp', 'OPTIONS')).status).toBe(200);
    expect(handed).toHaveLength(0);
    await through('/mcp', 'POST');
    expect(handed).toHaveLength(1);
  });

  it('runs inside the Worker handler, after the site\'s rate limit', async () => {
    const calls: string[] = [];
    const limited = createWorkerHandler({
      assets: { fetch: files },
      app,
      pages,
      before: [
        async (request, next) => (new URL(request.url).pathname === '/api/search' ? new Response('slow down', { status: 429 }) : next(request)),
        searchWarmup({
          paths: PATHS,
          start: () => {
            calls.push('started');
            return Promise.resolve();
          },
          waitUntil: () => {},
        }),
      ],
    });
    expect((await limited(new Request(`${HOST}/api/search`))).status).toBe(429);
    expect(calls).toEqual([]);
    await limited(new Request(`${HOST}/mcp`, { method: 'POST' }));
    expect(calls).toEqual(['started']);
  });
});
