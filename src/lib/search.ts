/**
 * Search over a Fumadocs `source`, for the site's search box and for any tool that wants the same answers.
 * Orama BM25 with `tokenizeSearchText`, reordered by each page's title, headings and description. A `SearchRanking` tunes the order.
 */

import { createFromSource, type QueryOptions, type SearchAPI } from 'fumadocs-core/search/server';
import type { DocsSource, SourcePage } from './source';
import { trimTrailingSlashes } from './canonical';
import { shapeRows, type SearchRow } from './search-results';
import { searchRecords, type StructuredData } from './search-records';

// Dropped from a query, never from the index.
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'for', 'from', 'how',
  'i', 'if', 'in', 'is', 'it', 'my', 'of', 'on', 'or', 'so', 'that', 'the', 'this', 'to',
  'was', 'what', 'when', 'where', 'which', 'who', 'why', 'with', 'you', 'your',
]);

const WORD = /[\p{L}\p{N}]+(?:[._-][\p{L}\p{N}]+)*/gu;

const CODE_NAME = /`([a-z0-9]+(?:-[a-z0-9]+)+)`/g;

const FLAG = /(?<![\p{L}\p{N}_-])--([\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*)/gu;

function stem(word: string): string {
  // `cors` must not become `cor`, which prefix-matches every `correct`.
  if (word.length < 5 || !/^[a-z]+$/.test(word)) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.endsWith('sses')) return word.slice(0, -2);
  if (/(?:ss|us|is)$/.test(word)) return word;
  return word.endsWith('s') ? word.slice(0, -1) : word;
}

/**
 * The search tokenizer: a hyphenated name matches with or without its dashes, plurals fold to singular, and accents and case are ignored.
 * Set `forQuery` for a search, not the index: a query drops stop words unless nothing else is left.
 */
export function tokenizeSearchText(text: string, forQuery: boolean): string[] {
  const folded = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    // A one-letter token prefix-matches every word that starts with it, so `owner's` must not split.
    .replace(/['\u2019]/g, '')
    .toLowerCase()
    .replace(/\bv(?=\d+\.\d)/g, '');
  const tokens = new Set<string>();
  // A short row such as `trash-purge` would outrank the pages about `trash` or `purge`, so it is held whole.
  const identifiers = new Set(Array.from(text.matchAll(CODE_NAME), (m) => m[1]));
  // A flag is a token of its own beside its word, or `--force` could not find the page that explains it.
  const flagNames = new Set<string>();
  for (const flag of folded.matchAll(FLAG)) {
    flagNames.add(flag[1]);
    tokens.add(`--${flag[1].replace(/-/g, '_')}`);
  }
  const words: string[] = [];
  for (const match of folded.match(WORD) ?? []) {
    const parts = match.split(/[._-]/);
    if (parts.length === 1) {
      words.push(match);
      continue;
    }
    tokens.add(parts.join('_'));
    // The index leaves a dotted name whole: a short row such as `webhooks.manage` would outrank the pages about webhooks.
    const dotted = match.includes('.');
    if (match.includes('_') || (dotted && !forQuery) || flagNames.has(match) || identifiers.has(match)) continue;
    for (const part of parts) {
      if (part.length < 2 || (dotted && !/^\p{L}+$/u.test(part)) || (forQuery && STOP_WORDS.has(part))) continue;
      tokens.add(stem(part));
    }
  }
  const kept = forQuery ? words.filter((w) => !STOP_WORDS.has(w) && !STOP_WORDS.has(stem(w))) : words;
  for (const word of kept.length > 0 ? kept : words) tokens.add(stem(word));
  return [...tokens];
}

/** The pages a search returns by default. Mirrored in the MCP tool description. */
export const DEFAULT_SEARCH_LIMIT = 10;
/** The most pages a search returns: a larger limit is cut to it. Mirrored in the MCP tool description. */
export const MAX_SEARCH_LIMIT = 50;

/** Snippets kept per page, so one page cannot crowd out the rest of the hits. */
export const MAX_SNIPPETS_PER_PAGE = 3;

export interface SearchHit {
  title: string;
  url: string;
  snippets: string[];
}

/** A docs path or URL as the slug array `source.getPage` expects. */
export function pathToSlugs(input: string): string[] {
  let p = input.trim();
  if (p.startsWith('http://') || p.startsWith('https://')) {
    try {
      p = new URL(p).pathname;
    } catch {
      // Not a parseable URL after all; fall through and treat it as a bare path.
    }
  }
  p = p.replace(/^\/+/, '');
  p = p.replace(/\.md$/i, '');
  p = trimTrailingSlashes(p);
  // The landing page's Markdown copy is `/index.md`, as `slugsToMarkdownPath` writes it.
  if (p === '' || p === 'index') return [];
  return p.split('/');
}

// Fumadocs returns a page as its own row plus up to 8 matching sections (`groupBy.maxResult`).
const ROWS_PER_PAGE = 9;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function toPlainText(text: string): string {
  return text
    .replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (whole, dec, hex, name) => {
      if (name) return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
      const code = dec ? Number(dec) : parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    });
}

export interface SearchPage extends SourcePage {
  /** The page's file path in the content folder, such as `use/quickstart.mdx`. */
  path: string;
}

/** The source this search reads: a Fumadocs `loader()` result. */
export interface SearchSource extends DocsSource {
  getPage(slugs: string[]): SearchPage | undefined;
  getPages(): SearchPage[];
}

/** What a site tells the search about its pages. Every field is optional. */
export interface SearchRanking {
  /** A page's kind, a key of `kindWeights`, usually read from its folder. */
  kindOf?: (page: SearchPage) => string;
  /** Places of rank a kind earns when the query names no code, flag or number. A kind not listed earns nothing. */
  kindWeights?: Record<string, number>;
  /** Whether a page explains an idea, so `what is an item` finds it before a guide that names items. */
  isConcept?: (page: SearchPage) => boolean;
  /** A page that repeats every term, such as a changelog, goes last unless `asked` says the query wants it. */
  lastResort?: { url: string; asked: (query: string) => boolean };
}

const MAX_PASSAGE_LENGTH = 240;

// Removes the last `mark` when they are odd in number, so a cut never leaves one open.
function closeMark(text: string, mark: string): string {
  const count = text.split(mark).length - 1;
  if (count % 2 === 0) return text;
  const at = text.lastIndexOf(mark);
  return `${text.slice(0, at)}${text.slice(at + mark.length)}`;
}

export function trimPassage(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= MAX_PASSAGE_LENGTH) return flat;
  const cut = flat.slice(0, MAX_PASSAGE_LENGTH);
  const space = cut.lastIndexOf(' ');
  const words = space > 0 ? cut.slice(0, space) : cut;
  return `${closeMark(closeMark(words, '**'), '`').trimEnd()}...`;
}

type StructuredPage = StructuredData;

// More than a search asks for: a guide that BM25 puts tenth must be able to come first once its title and headings are weighed.
const CANDIDATE_PAGES = 30;

// What each part of a page earns it, in places of rank, when a query's words are in it.
const TITLE_WEIGHT = 6;
const EXACT_WEIGHT = 2;
// Under the smallest step between two kinds, so a heading never lifts a page over one of a better kind.
const HEADING_WEIGHT = 1.2;
const DESCRIPTION_WEIGHT = 1.5;
const CONCEPT_WEIGHT = 3;
const ASKS_WHAT = /^\s*what(?:\s+(?:is|are)\b|['’]s\b)/iu;

interface TextProfile {
  have: Set<string>;
  /** Neighbouring words run together: `back` and `up` make `backup`. */
  joined: Set<string>;
  bare: number;
}

interface PageProfile {
  kind: string;
  concept: boolean;
  title: TextProfile;
  headings: TextProfile[];
  description: TextProfile;
}

// Two rows with the same terms can differ in the last float digits by the order the index summed in, so ties are compared after this rounding.
function scoreTier(score: number): number {
  return Math.round(score * 1e6);
}

type Row = [id: number, score: number, row: { page_id?: unknown }];

const SCORED_QUERIES = 100;

// The index keeps a four-letter plural (`keys`) as it is so `cors` stays `cors`; a query's plural meets its singular here.
function singular(word: string): string {
  return word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
}

function profileText(text: string): TextProfile {
  const words = tokenizeSearchText(text, false);
  const one = words.map(singular);
  return {
    have: new Set(one),
    joined: new Set(one.slice(1).map((word, i) => one[i] + word)),
    bare: words.filter((word) => !STOP_WORDS.has(word)).length,
  };
}

// The share of a query's words a text holds, with `backup` meeting `back up` either way. `query` holds singulars.
function coverage(query: string[], text: TextProfile): number {
  if (query.length === 0 || text.have.size === 0) return 0;
  const covered = new Set<number>();
  query.forEach((word, i) => {
    if (text.have.has(word) || text.joined.has(word)) covered.add(i);
    if (i + 1 < query.length && text.have.has(word + query[i + 1])) {
      covered.add(i);
      covered.add(i + 1);
    }
  });
  return covered.size / query.length;
}

// A hyphen, a sentence's full stop and a small number such as the 2 of "2 computers" name nothing.
// Each alternative starts only where its run starts, so one long run is read once, not from every position.
const NAMES_AN_IDENTIFIER = /_|(?<![\p{L}\p{N}-])--\p{L}|(?<!\p{L})\p{L}{2,}\.\p{L}{2}|\d{3}|(?<!\d)\d+\.\d/u;

export function namesAnIdentifier(query: string): boolean {
  return NAMES_AN_IDENTIFIER.test(query);
}

/** A site's search index: Fumadocs' search API, and the best BM25 score of each page for the query just searched. */
export type PageSearchServer = SearchAPI<QueryOptions & { mode?: 'full' | 'vector' }> & {
  pageScores(query: string): Map<string, number>;
};

export interface Search {
  /** The index over the source's pages. A route hands it to the search box: `searchServer.GET(request)`. */
  searchServer: PageSearchServer;
  /** An index over the pages `getPages` gives, for a test that needs another order. */
  createSearchServer(getPages?: () => SearchPage[]): PageSearchServer;
  /** Full-text search, one hit per page. */
  searchDocs(query: string, limit?: number, server?: PageSearchServer): Promise<{ hits: SearchHit[] }>;
  /** Builds the index and the page profiles now, so no search has to. A failed build is tried again by the next call. */
  warm(): Promise<void>;
}

/** The search of one source. Call it once, next to the `loader()`: the index and page profiles are built once per isolate. */
export function createSearch(source: SearchSource, ranking: SearchRanking = {}): Search {
  type Page = SearchPage;
  const kindWeights = ranking.kindWeights ?? {};
  const weightOf = (kind: string | undefined) => (kind === undefined ? 0 : (kindWeights[kind] ?? 0));
  const kindOf = (page: Page) => ranking.kindOf?.(page) ?? 'page';

  let namedPages: Map<string, { title: string; url: string }[]> | undefined;
  let profiles: Promise<Map<string, PageProfile>> | undefined;

  // Built from every page, so a page named by a common word such as `note` is found even when the word matches too many rows to be among the results.
  function pagesNamed(wanted: string): { title: string; url: string }[] {
    if (!namedPages) {
      namedPages = new Map();
      for (const page of source.getPages()) {
        const data = page.data as { title: string; identifier?: string };
        for (const name of [data.title, data.identifier]) {
          if (!name) continue;
          const key = tokenizeSearchText(name, true).join(' ');
          namedPages.set(key, [...(namedPages.get(key) ?? []), { title: data.title, url: page.url }]);
        }
      }
    }
    return namedPages.get(wanted) ?? [];
  }

  // Fumadocs's own index names a page with no title by its file name, without folders or extension.
  function titleOf(page: Page): string {
    return (page.data as { title?: string }).title ?? page.path.replace(/^.*\//, '').replace(/(?<=.)\.[^.]*$/, '');
  }

  const recordsOf = new WeakMap<object, StructuredPage>();

  async function structuredOf(page: Page): Promise<StructuredPage | undefined> {
    const { structuredData, load } = page.data as {
      structuredData?: StructuredPage | (() => Promise<StructuredPage>);
      load?: () => Promise<{ structuredData?: StructuredPage }>;
    };
    const raw = structuredData
      ? typeof structuredData === 'function'
        ? await structuredData()
        : structuredData
      : typeof load === 'function'
        ? (await load()).structuredData
        : undefined;
    if (!raw) return undefined;
    let records = recordsOf.get(raw);
    if (!records) recordsOf.set(raw, (records = searchRecords(raw)));
    return records;
  }

  async function passageUnder(url: string, headingId: string): Promise<string | null> {
    const page = source.getPage(pathToSlugs(url));
    if (!page) return null;
    const structured = await structuredOf(page);
    const passage = structured?.contents.find((c) => c.heading === headingId && c.content.trim());
    return passage ? trimPassage(passage.content) : null;
  }

  // Reads only what a page is, never where it sits in the index or a folder listing, so the same pages give the same order.
  function comparePages(left: Page, right: Page): number {
    const kinds = weightOf(kindOf(right)) - weightOf(kindOf(left));
    if (kinds !== 0) return kinds;
    const [a, b] = [left.data.title ?? '', right.data.title ?? ''];
    const titles = a < b ? -1 : a > b ? 1 : 0;
    if (titles !== 0) return titles;
    return left.url < right.url ? -1 : left.url > right.url ? 1 : 0;
  }

  // Left alone, Orama orders tied rows by indexing order, so the pages cut off at the row limit would depend on it.
  function compareRows(a: Row, b: Row): number {
    if (scoreTier(a[1]) !== scoreTier(b[1])) return scoreTier(b[1]) - scoreTier(a[1]);
    const left = typeof a[2].page_id === 'string' ? source.getPage(pathToSlugs(a[2].page_id)) : undefined;
    const right = typeof b[2].page_id === 'string' ? source.getPage(pathToSlugs(b[2].page_id)) : undefined;
    return (left && right ? comparePages(left, right) : 0) || a[0] - b[0];
  }

  function compareUrls(a: string, b: string): number {
    const left = source.getPage(pathToSlugs(a));
    const right = source.getPage(pathToSlugs(b));
    return (left && right ? comparePages(left, right) : 0) || (a < b ? -1 : a > b ? 1 : 0);
  }

  // Fumadocs returns rows without their BM25 scores, so the index keeps each page's best one in `pageScores`, which `searchDocs` needs to tell a tie from a lead.
  function createSearchServer(getPages: () => Page[] = () => source.getPages()): PageSearchServer {
    const scores = new Map<string, Map<string, number>>();
    // Fumadocs starts every breadcrumb with the tree's name, which the box has no use for.
    const getPageTree = () => ({ ...source.getPageTree(), name: '' });
    const server = createFromSource({ ...source, getPages, getPageTree } as never, {
      buildIndex: async (page: Page) => {
        const structuredData = await structuredOf(page);
        if (!structuredData) throw new Error(`The page ${page.url} has no structured data to index.`);
        return { title: titleOf(page), description: (page.data as { description?: string }).description, url: page.url, id: page.url, structuredData };
      },
      search: { sortBy: compareRows as never },
      plugins: [
        {
          name: 'page-scores',
          afterSearch: (_db, params, _language, results) => {
            if (!params.term) return;
            const pages = new Map<string, number>();
            for (const hit of results.hits) {
              const id = (hit.document as { page_id?: unknown }).page_id;
              if (typeof id === 'string' && !pages.has(id)) pages.set(id, hit.score);
            }
            scores.delete(params.term);
            scores.set(params.term, pages);
            if (scores.size > SCORED_QUERIES) scores.delete(scores.keys().next().value as string);
          },
        },
      ],
      tokenizer: {
        language: 'english',
        normalizationCache: new Map(),
        tokenize: (raw, _language, property) => tokenizeSearchText(raw, property === undefined),
      },
    });
    const answer = server.GET;
    return Object.assign(server, {
      async GET(request: Request) {
        const response = await answer(request);
        const asked = (new URL(request.url).searchParams.get('query') ?? '').split(/\s+/).filter(Boolean);
        const words = asked.filter((word) => !STOP_WORDS.has(word.toLowerCase()));
        return Response.json(shapeRows((await response.json()) as SearchRow[], words.length > 0 ? words : asked));
      },
      pageScores(query: string): Map<string, number> {
        const found = scores.get(query);
        if (!found) throw new Error(`The search index kept no scores for "${query}".`);
        return found;
      },
    });
  }

  // Fumadocs builds the Orama index lazily on first query and caches it against this instance, so one instance serves the search box and every tool.
  const searchServer = createSearchServer();

  function pageProfiles(): Promise<Map<string, PageProfile>> {
    profiles ??= (async () => {
      const map = new Map<string, PageProfile>();
      for (const page of source.getPages()) {
        const data = page.data as { description?: string };
        const structured = await structuredOf(page);
        map.set(page.url, {
          kind: kindOf(page),
          concept: ranking.isConcept?.(page) ?? false,
          title: profileText(titleOf(page)),
          headings: (structured?.headings ?? []).map((h) => profileText(h.content)),
          description: profileText(data.description ?? ''),
        });
      }
      return map;
    })().catch((error) => {
      // A failed build is not kept, or every later search would fail with it.
      profiles = undefined;
      throw error;
    });
    return profiles;
  }

  // BM25 weighs rows by length and count, so a reference page that repeats a word outranks the guide that is about it.
  function boost(profile: PageProfile, words: string[], task: boolean, asksWhat: boolean): number {
    const exactly = (text: TextProfile) => coverage(words, text) === 1 && text.bare === words.length;
    const heading = profile.headings.reduce((best, h) => Math.max(best, coverage(words, h)), 0);
    const headingExact = profile.headings.some(exactly);
    return (
      TITLE_WEIGHT * coverage(words, profile.title) ** 2 +
      (exactly(profile.title) ? EXACT_WEIGHT : 0) +
      HEADING_WEIGHT * (headingExact ? 1 : heading ** 2) +
      DESCRIPTION_WEIGHT * coverage(words, profile.description) ** 2 +
      (task ? weightOf(profile.kind) : 0) +
      (asksWhat && profile.concept ? CONCEPT_WEIGHT : 0)
    );
  }

  async function warm(): Promise<void> {
    await Promise.all([searchServer.search('', { limit: 1 }), pageProfiles()]);
  }

  async function searchDocs(
    query: string,
    limit: number = DEFAULT_SEARCH_LIMIT,
    server: PageSearchServer = searchServer,
  ): Promise<{ hits: SearchHit[] }> {
    if (!query.trim()) return { hits: [] };
    const cap = Math.min(Math.max(Math.trunc(limit), 1), MAX_SEARCH_LIMIT);

    const task = !namesAnIdentifier(query);
    const asksWhat = ASKS_WHAT.test(query);
    // `sign-in` is the `sign in` of the guide for a task, but a page that writes the hyphen still ranks first as typed, so both are searched.
    const spaced = query.replace(/(?<=\p{L})-(?=\p{L})/gu, ' ');
    const searched = task && spaced !== query ? [query, spaced] : [query];

    // More pages than asked for: the ranking moves a page up, and the last-resort page can fall from first, so its replacement must already be in.
    const lists = await Promise.all(
      searched.map((q) => server.search(q, { limit: Math.max(cap + 1, CANDIDATE_PAGES) * ROWS_PER_PAGE })),
    );

    // A page's rank is its place by BM25 score, best of the searches; pages that tie share the middle of their places, so index order decides nothing.
    const rowsByPage = new Map<string, Awaited<(typeof lists)[number]>>();
    const rankOf = new Map<string, number>();
    lists.forEach((results, i) => {
      const scores = server.pageScores(searched[i]);
      const pages = [...new Set(results.map((r) => r.url.split('#')[0]))];
      const tiers = pages.map((url) => scoreTier(scores.get(url) ?? Number.NaN));
      for (let first = 0, last = 0; first < pages.length; first = last + 1) {
        for (last = first; last + 1 < pages.length && tiers[last + 1] === tiers[first]; ) last++;
        for (let at = first; at <= last; at++) {
          rankOf.set(pages[at], Math.min(rankOf.get(pages[at]) ?? Infinity, (first + last) / 2));
        }
      }
      for (const r of results) {
        const url = r.url.split('#')[0];
        const rows = rowsByPage.get(url) ?? [];
        if (!rows.some((row) => row.url === r.url && row.content === r.content)) rowsByPage.set(url, [...rows, r]);
      }
    });

    const words = tokenizeSearchText(query, true);
    const rankWords = tokenizeSearchText(task ? spaced : query, true).map(singular);
    const known = await pageProfiles();
    const ranked = [...rankOf]
      .map(([url, rank]) => {
        const profile = known.get(url);
        return { url, rank, place: rank - (profile ? boost(profile, rankWords, task, asksWhat) : 0) };
      })
      .sort((a, b) => a.place - b.place || a.rank - b.rank || compareUrls(a.url, b.url))
      .map((c) => c.url);

    // A query that is a page's name asks for that page, but for a task a worse kind is not lifted over the best-ranked page: "restore a backup" is the guide, not the operation.
    const topKind = known.get(ranked[0])?.kind;
    const named = pagesNamed(words.join(' '))
      .map((p) => p.url)
      .filter((url) => !task || !topKind || weightOf(known.get(url)?.kind) >= weightOf(topKind));
    const first = [...ranked.filter((url) => named.includes(url)), ...named.filter((url) => !ranked.includes(url))];
    const order = [...first, ...ranked.filter((url) => !named.includes(url))];
    const lastResort = ranking.lastResort;
    const held = lastResort ? order.indexOf(lastResort.url) : -1;
    if (lastResort && held !== -1) {
      const [page] = order.splice(held, 1);
      if (lastResort.asked(query)) order.unshift(page);
      else order.push(page);
    }

    const hits: SearchHit[] = [];
    for (const url of order.slice(0, cap)) {
      const page = source.getPage(pathToSlugs(url));
      const rows = rowsByPage.get(url) ?? [];
      const entry: SearchHit = {
        url,
        title:
          page?.data.title ??
          toPlainText(
            rows[0]?.type === 'page' || !Array.isArray(rows[0]?.breadcrumbs) || rows[0].breadcrumbs.length === 0
              ? (rows[0]?.content ?? '')
              : rows[0].breadcrumbs[0],
          ),
        snippets: [],
      };
      for (const r of rows) {
        if (r.type === 'page' || !r.content || entry.snippets.length >= MAX_SNIPPETS_PER_PAGE) continue;
        const hash = r.url.split('#')[1];
        const snippet =
          r.type === 'heading' && hash
            ? ((await passageUnder(url, hash)) ?? toPlainText(r.content))
            : toPlainText(r.content);
        // A table repeats the same cell text on every row.
        if (!entry.snippets.includes(snippet)) entry.snippets.push(snippet);
      }
      hits.push(entry);
    }
    return { hits };
  }

  return { searchServer, createSearchServer, searchDocs, warm };
}
