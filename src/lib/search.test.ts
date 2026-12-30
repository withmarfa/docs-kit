import { describe, expect, it } from 'vitest';
import { fakeSource, generated, written } from '../test/fake-source';
import { createSearch, namesAnIdentifier, pathToSlugs, tokenizeSearchText, trimPassage, MAX_SEARCH_LIMIT } from './search';

describe('tokenizeSearchText', () => {
  it('lowercases, stems and drops accents and apostrophes', () => {
    expect(tokenizeSearchText("Owner's Cafés", false)).toEqual(tokenizeSearchText('owners cafes', false));
  });

  it('keeps a flag whole and as a word of its own', () => {
    const tokens = tokenizeSearchText('--force', true);
    expect(tokens).toContain('--force');
    expect(tokens).toContain('force');
  });

  it('drops a query\'s stop words, unless nothing else is left', () => {
    expect(tokenizeSearchText('what is a deploy', true)).not.toContain('is');
    expect(tokenizeSearchText('what is', true).length).toBeGreaterThan(0);
  });

  it('reads a hyphenated word of a query as its words', () => {
    expect(tokenizeSearchText('back-up', true)).toEqual(expect.arrayContaining(['back_up', 'back', 'up']));
  });
});

describe('pathToSlugs', () => {
  it.each([
    ['/run/deploy', ['run', 'deploy']],
    ['run/deploy.md', ['run', 'deploy']],
    ['https://docs.example.com/run/deploy/', ['run', 'deploy']],
    ['/', []],
    ['index', []],
    ['/index.md', []],
  ])('reads %s', (input, slugs) => {
    expect(pathToSlugs(input)).toEqual(slugs);
  });
});

describe('trimPassage', () => {
  it('cuts a long passage at a word boundary, and never leaves a mark open', () => {
    const text = `${'word '.repeat(80)}`.trim();
    const trimmed = trimPassage(text);
    expect(trimmed.length).toBeLessThan(text.length);
    expect(trimmed.endsWith('word...')).toBe(true);
    expect(trimPassage(`a \`b ${'x '.repeat(200)}`).match(/`/g) ?? []).toEqual([]);
  });
});

describe('createSearch over the structured data of fumadocs-core 17.0', () => {
  const page = written('run/words', 'Words', '', {
    structuredData: {
      headings: [{ id: 'terms', content: 'Terms' }],
      contents: [
        { heading: 'terms', content: '<Card title="Go" href="/go">Zebrafish are striped.</Card>' },
        { heading: 'terms', content: '| Word       | Means  |\n| ---------- | ------ |\n| `quokka`   | Marsupial |', table: 'table-0' },
        { heading: 'terms', content: '| Word | Means |\n| ---- | ----- |\n| okapi | Forest giraffe |', table: 'table-0' },
      ],
    },
  });
  const search = createSearch(fakeSource([page]));

  it('finds a table cell and a component by their text', async () => {
    expect((await search.searchDocs('marsupial')).hits.map((hit) => hit.url)).toEqual(['/run/words']);
    expect((await search.searchDocs('zebrafish')).hits.map((hit) => hit.url)).toEqual(['/run/words']);
  });

  it('indexes a header once, and no component tag', async () => {
    const rows = (await search.searchServer.search('card')) as { content: string }[];
    expect(rows).toEqual([]);
    const headers = (await search.searchServer.search('word')) as { content: string }[];
    expect(headers.filter((row) => row.content === 'Word')).toHaveLength(1);
  });

  it('answers a heading with its first passage as text', async () => {
    const [hit] = (await search.searchDocs('terms')).hits;
    expect(hit.snippets[0]).toBe('Go Zebrafish are striped.');
  });
});

describe('createSearch without a ranking', () => {
  const search = createSearch(fakeSource());

  it('still searches: a page is found by the words of its text', async () => {
    const { hits } = await search.searchDocs('deploy');
    expect(hits.map((hit) => hit.url)).toContain('/run/deploy');
    expect(hits[0].title).toBeTruthy();
  });

  it('finds a generated page by its description', async () => {
    const { hits } = await search.searchDocs('item id');
    expect(hits.map((hit) => hit.url)).toContain('/reference/api/items/getItem');
  });

  it('finds nothing for words no page holds, instead of throwing', async () => {
    expect((await search.searchDocs('zzzyxqq')).hits).toEqual([]);
  });

  it('puts the page a query names first', async () => {
    const { hits } = await search.searchDocs('quickstart');
    expect(hits[0].url).toBe('/quickstart');
  });

  it('limits the hits, and never above the ceiling', async () => {
    expect((await search.searchDocs('the', 1)).hits.length).toBeLessThanOrEqual(1);
    expect((await search.searchDocs('deploy', MAX_SEARCH_LIMIT * 10)).hits.length).toBeLessThanOrEqual(MAX_SEARCH_LIMIT);
  });

  it('keeps no state between two searches over different sources', async () => {
    const other = createSearch(fakeSource([written('only', 'Only page', 'A sentence about gardening.')]));
    expect((await other.searchDocs('deploy')).hits).toEqual([]);
    expect((await other.searchDocs('gardening')).hits.map((hit) => hit.url)).toEqual(['/only']);
    expect((await search.searchDocs('gardening')).hits).toEqual([]);
  });
});

describe('createSearch with a ranking', () => {
  const source = () =>
    fakeSource([
      written('guides/ship', 'Ship it', 'How to ship a release, step by step.'),
      generated('reference/api/ships/createShip', 'Ship it', 'Creates a ship for a release.'),
      written('changelog', 'Changelog', 'Ship ship ship. Every release ships things.'),
    ]);

  it('puts a better kind first when two pages match equally', async () => {
    const search = createSearch(source(), {
      kindOf: (page) => (page.url.startsWith('/guides') ? 'guide' : page.url.startsWith('/reference') ? 'operation' : 'reference'),
      kindWeights: { guide: 5, reference: 0, operation: -3 },
    });
    const urls = (await search.searchDocs('ship it')).hits.map((hit) => hit.url);
    expect(urls.indexOf('/guides/ship')).toBeLessThan(urls.indexOf('/reference/api/ships/createShip'));
  });

  it('puts a last-resort page after the others unless the query asks for it', async () => {
    const search = createSearch(source(), {
      lastResort: { url: '/changelog', asked: (query) => /changelog|release notes/i.test(query) },
    });
    const plain = (await search.searchDocs('ship')).hits.map((hit) => hit.url);
    expect(plain.at(-1)).toBe('/changelog');
    const asked = (await search.searchDocs('ship changelog')).hits.map((hit) => hit.url);
    expect(asked[0]).toBe('/changelog');
  });
});

describe('createSearch over pages that load their structured data', () => {
  function loading(path: string, title: string | undefined, body: string) {
    const base = written(path, 'x', body);
    const { structuredData } = base.data;
    return { ...base, data: { title, load: async () => ({ structuredData }) } } as never;
  }

  it('indexes a page whose data is behind load()', async () => {
    const search = createSearch(fakeSource([loading('run/loaded', 'Loaded', 'A narwhal swims.')]));
    expect((await search.searchDocs('narwhal')).hits.map((hit) => hit.url)).toEqual(['/run/loaded']);
  });

  it('titles a page with no title by its file name, without folders or extension', async () => {
    const search = createSearch(fakeSource([loading('run/quick-start', undefined, 'A narwhal swims.')]));
    const rows = (await search.searchServer.search('narwhal')) as { content: string; type: string }[];
    expect(rows.find((row) => row.type === 'page')?.content).toBe('quick-start');
    expect((await search.searchDocs('narwhal')).hits.map((hit) => hit.url)).toEqual(['/run/quick-start']);
  });
});

describe('the page profiles that search ranks by', () => {
  it('are built again after a failed build, not kept as a rejection', async () => {
    let calls = 0;
    const flaky = written('run/a', 'A page', 'A sentence about the page.');
    const structured = flaky.data.structuredData;
    Object.defineProperty(flaky.data, 'structuredData', {
      get: () => async () => {
        calls += 1;
        if (calls === 1) throw new Error('not ready');
        return structured;
      },
    });
    const search = createSearch(fakeSource([flaky]));
    await expect(search.searchDocs('page')).rejects.toThrow('not ready');
    const { hits } = await search.searchDocs('page');
    expect(hits.map((hit) => hit.url)).toEqual(['/run/a']);
  });
});

describe('warm', () => {
  function counted(failFirst = false) {
    let loads = 0;
    const page = written('run/a', 'A page', 'A sentence about the page.');
    const structured = page.data.structuredData;
    Object.defineProperty(page.data, 'structuredData', {
      get: () => async () => {
        loads += 1;
        if (failFirst && loads === 1) throw new Error('not ready');
        return structured;
      },
    });
    return { search: createSearch(fakeSource([page])), loads: () => loads };
  }

  it('builds the index and the page profiles, so a search and another warm build nothing', async () => {
    const { search, loads } = counted();
    await search.warm();
    const built = loads();
    expect(built).toBe(2);
    expect((await search.searchDocs('page')).hits.map((hit) => hit.url)).toEqual(['/run/a']);
    await search.warm();
    expect(loads()).toBe(built);
  });

  it('builds again after a failed build, and the search after it finds the page', async () => {
    const { search } = counted(true);
    await expect(search.warm()).rejects.toThrow('not ready');
    await search.warm();
    expect((await search.searchDocs('page')).hits.map((hit) => hit.url)).toEqual(['/run/a']);
  });
});

describe('namesAnIdentifier', () => {
  it('is true for a code, a flag, a dotted name and a number of three digits or a version', () => {
    for (const query of ['EXAMPLE_API_KEY', 'type_not_permitted', 'next_cursor', '--force', 'tool export --scope', 'core.task', 'webhooks.manage', '429', 'exit code 404', '0.0.24', 'v0.0.24']) {
      expect(namesAnIdentifier(query), query).toBe(true);
    }
  });

  it('is false for words, whatever hyphen, one-digit number or full stop is among them', () => {
    for (const query of ['sign-in', 'set-up', 'read-only', 'self-hosted', 'sync a folder on 2 computers', 'exit code 5', 'back-up', 'e.g. a note', 'install.', 'a well-known --- dash', 'Idempotency-Key']) {
      expect(namesAnIdentifier(query), query).toBe(false);
    }
  });

  it('reads a query that is one long run of letters or digits in linear time', () => {
    const started = performance.now();
    expect(namesAnIdentifier('a'.repeat(100_000))).toBe(false);
    expect(namesAnIdentifier(`${'1'.repeat(100_000)}.`)).toBe(true);
    expect(namesAnIdentifier(`${'b'.repeat(100_000)}.c`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('tokenizeSearchText in depth', () => {
  it('reads a flag, a hyphenated name and a code as the same token however it is written', () => {
    expect(tokenizeSearchText('`--print-token`', false)).toContain('print_token');
    expect(tokenizeSearchText('--print-token', true)).toEqual(['--print_token', 'print_token']);
    expect(tokenizeSearchText('next_cursor', true)).toEqual(['next_cursor']);
    expect(tokenizeSearchText('core.note', true)).toEqual(['core_note', 'core', 'note']);
  });

  it('holds a flag as its own token as well as its words, so a one-word flag is not just a word', () => {
    expect(tokenizeSearchText('tool export --force', false)).toEqual(expect.arrayContaining(['--force', 'force']));
    expect(tokenizeSearchText('--s3-prefix', false)).toEqual(expect.arrayContaining(['--s3_prefix', 's3_prefix']));
    expect(tokenizeSearchText('a --- b, well-known', false)).not.toContain('--well_known');
  });

  it('indexes a hyphenated name and its words, and a code only whole', () => {
    expect(tokenizeSearchText('Idempotency-Key', false)).toEqual(expect.arrayContaining(['idempotency_key', 'idempotency', 'key']));
    expect(tokenizeSearchText('type_not_permitted', false)).toEqual(['type_not_permitted']);
  });

  it('queries a hyphenated word whole and as its words, unless it is in code', () => {
    expect(tokenizeSearchText('back-up', true)).toEqual(['back_up', 'back', 'up']);
    expect(tokenizeSearchText('Print-Token', true)).toEqual(['print_token', 'print', 'token']);
    expect(tokenizeSearchText('webhook-poll', true)).toEqual(['webhook_poll', 'webhook', 'poll']);
    expect(tokenizeSearchText('`webhook-poll`', true)).toEqual(['webhook_poll']);
    expect(tokenizeSearchText('parent-of', true)).toEqual(['parent_of', 'parent']);
  });

  it('queries a code whole, so one that no page uses matches nothing', () => {
    expect(tokenizeSearchText('NO_COLOR', true)).toEqual(['no_color']);
  });

  it('drops stop words from a query, and keeps them when nothing else is left', () => {
    expect(tokenizeSearchText('how do I back up my data', true)).toEqual(['back', 'up', 'data']);
    expect(tokenizeSearchText('the', true)).toEqual(['the']);
    expect(tokenizeSearchText('the', false)).toEqual(['the']);
  });

  it('folds a plural to its singular, and leaves a short word and a code alone', () => {
    expect(tokenizeSearchText('items', true)).toEqual(['item']);
    expect(tokenizeSearchText('properties', true)).toEqual(['property']);
    expect(tokenizeSearchText('status', true)).toEqual(['status']);
    // `cors` stemmed to `cor` would prefix-match every `correct`.
    expect(tokenizeSearchText('CORS', true)).toEqual(['cors']);
    expect(tokenizeSearchText('429', true)).toEqual(['429']);
  });

  it('ignores accents and case', () => {
    expect(tokenizeSearchText('Café', true)).toEqual(['cafe']);
  });

  it('keeps a word with an apostrophe whole, so no one-letter token prefix-matches every word', () => {
    expect(tokenizeSearchText("what's new", true)).toEqual(['new']);
    expect(tokenizeSearchText("can’t overwrite", true)).toEqual(['cant', 'overwrite']);
    expect(tokenizeSearchText("the owner's key", false)).toEqual(expect.arrayContaining(['owner', 'key']));
    for (const text of ["what's new", "can't overwrite", "doesn't", "owner's"]) {
      for (const forQuery of [true, false]) {
        for (const token of tokenizeSearchText(text, forQuery)) expect(token.length, `${text}: "${token}"`).toBeGreaterThan(1);
      }
    }
  });

  it('queries the letter-only parts of a dotted name as well as the whole, and not its numbers', () => {
    expect(tokenizeSearchText('core.task', true)).toEqual(['core_task', 'core', 'task']);
    expect(tokenizeSearchText('0.0.24', true)).toEqual(['0_0_24']);
  });

  it('indexes a dotted name and a hyphenated identifier in code only whole', () => {
    // Its parts would outrank the pages about webhooks.
    expect(tokenizeSearchText('`webhooks.manage`', false)).toEqual(['webhooks_manage']);
    expect(tokenizeSearchText('`webhook-poll`', false)).toEqual(['webhook_poll']);
    expect(tokenizeSearchText('the `Idempotency-Key` header', false)).toContain('idempotency');
    expect(tokenizeSearchText('a command-line app', false)).toContain('command');
  });

  it('reads a version the same with or without its v', () => {
    expect(tokenizeSearchText('v0.0.24', false)).toEqual(tokenizeSearchText('0.0.24', false));
    expect(tokenizeSearchText('v0.0.24', true)).toEqual(tokenizeSearchText('0.0.24', true));
    expect(tokenizeSearchText('video', true)).toEqual(['video']);
    expect(tokenizeSearchText('v2', true)).toEqual(['v2']);
  });
});

describe('trimmed passages', () => {
  it('are cut at a word, not to one character', () => {
    const long = `${'a'.repeat(300)} tail`;
    const trimmed = trimPassage(long);
    expect(trimmed.length).toBeGreaterThan(100);
    expect(trimmed.endsWith('...')).toBe(true);
    expect(trimPassage('short passage')).toBe('short passage');
  });

  it('do not end inside bold or code', () => {
    const base = 'word '.repeat(47);
    const short = 'word '.repeat(30);
    for (const open of ['**', '`']) {
      const trimmed = trimPassage(`${base}${open}the files stay where they are, as long as they like ${open}and more words follow here`);
      expect(trimmed.replace(/\.\.\.$/, '').trimEnd(), trimmed).not.toMatch(/(\*\*|`)[^*`]*$/);
    }
    expect(trimPassage(`${short}**bold** and more words follow here for a long while yet, enough to pass the limit, and then a good deal more, past it`)).toContain('**bold**');
  });
});


describe('the search box route', () => {
  const body = Array.from({ length: 6 }, (_, i) => `Snapshot ${i} is taken. ${'Filler words. '.repeat(30)}`);
  const source = () =>
    fakeSource([
      {
        ...written('run/snapshots', 'Snapshots', 'x'),
        data: {
          ...written('run/snapshots', 'Snapshots', 'x').data,
          structuredData: { headings: [], contents: body.map((content) => ({ content })) },
        },
      },
      written('run/restore', 'Restore', 'Restore a snapshot.'),
    ]);

  it('shows at most three rows under a page, each on one line', async () => {
    const { searchServer } = createSearch(source());
    const response = await searchServer.GET(new Request('https://docs.test/api/search?query=snapshot'));
    const rows = (await response.json()) as { type: string; content: string; url: string }[];
    const snapshots = rows.filter((r) => r.url.startsWith('/run/snapshots'));
    expect(snapshots.filter((r) => r.type !== 'page').length).toBeLessThanOrEqual(3);
    expect(rows.some((r) => r.url.startsWith('/run/restore'))).toBe(true);
    for (const r of rows.filter((r) => r.type !== 'page')) expect(r.content.length).toBeLessThan(130);
  });

  it('cuts a long row around the query\'s words, not around a word such as "the"', async () => {
    const long = `${'the before '.repeat(30)}the snapshot is taken ${'after '.repeat(30)}`;
    const page = written('run/long', 'Long', 'A long page.');
    const { searchServer } = createSearch(fakeSource([{ ...page, data: { ...page.data, structuredData: { headings: [], contents: [{ heading: undefined, content: long }] } } }]));
    const response = await searchServer.GET(new Request('https://docs.test/api/search?query=the+snapshot'));
    const row = ((await response.json()) as { type: string; content: string }[]).find((r) => r.type === 'text');
    expect(row?.content).toMatch(/^… .*the snapshot is taken.* …$/);
  });

  it('starts a breadcrumb at the section, not at the site\'s own name', async () => {
    const { searchServer } = createSearch(fakeSource());
    const response = await searchServer.GET(new Request('https://docs.test/api/search?query=deploy'));
    const rows = (await response.json()) as { url: string; breadcrumbs?: string[] }[];
    const deploy = rows.find((r) => r.url === '/run/deploy' && r.breadcrumbs);
    expect(deploy?.breadcrumbs?.[0]).toBe('Run');
    expect(rows.flatMap((r) => r.breadcrumbs ?? [])).not.toContain('Docs');
  });

  it('answers a query with nothing in it with an empty list', async () => {
    const { searchServer } = createSearch(source());
    const response = await searchServer.GET(new Request('https://docs.test/api/search?query='));
    expect(await response.json()).toEqual([]);
  });

  it('leaves the raw rows to the tools that search it', async () => {
    const { searchServer } = createSearch(source());
    const rows = await searchServer.search('snapshot');
    expect(rows.filter((r) => r.url.startsWith('/run/snapshots') && r.type !== 'page').length).toBeGreaterThan(3);
  });
});
