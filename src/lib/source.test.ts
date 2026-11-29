import { describe, expect, it } from 'vitest';
import { fakeSource } from '../test/fake-source';
import { createSourceHelpers } from './source';

const source = fakeSource();
const helpers = createSourceHelpers(source);

describe('markdownPathToSlugs and slugsToMarkdownPath', () => {
  it('turns a Markdown path into the slugs of its page, and index into the landing page', () => {
    expect(helpers.markdownPathToSlugs([])).toEqual([]);
    expect(helpers.markdownPathToSlugs(['index.md'])).toEqual([]);
    expect(helpers.markdownPathToSlugs(['run', 'deploy.md'])).toEqual(['run', 'deploy']);
    expect(helpers.markdownPathToSlugs(['quickstart'])).toEqual(['quickstart']);
  });

  it('writes the path of a page\'s Markdown copy, under the docs route', () => {
    expect(helpers.slugsToMarkdownPath([])).toEqual({ segments: ['index.md'], url: '/index.md' });
    expect(helpers.slugsToMarkdownPath(['run', 'deploy']).url).toBe('/run/deploy.md');
    expect(createSourceHelpers(source, { docsRoute: '/docs' }).slugsToMarkdownPath(['run', 'deploy']).url).toBe('/docs/run/deploy.md');
  });
});

describe('pageForPath', () => {
  it('finds a page with or without one trailing slash, and the landing page at the root', () => {
    expect(helpers.pageForPath('/')?.url).toBe('/');
    expect(helpers.pageForPath('/quickstart')?.url).toBe('/quickstart');
    expect(helpers.pageForPath('/quickstart/')?.url).toBe('/quickstart');
    expect(helpers.pageForPath('/run/deploy')?.url).toBe('/run/deploy');
  });

  it('finds no page for an empty segment', () => {
    expect(helpers.pageForPath('//')).toBeUndefined();
    expect(helpers.pageForPath('/run//deploy')).toBeUndefined();
    expect(helpers.pageForPath('/quickstart//')).toBeUndefined();
  });

  it('finds no page for a bad percent-encoding, instead of throwing', () => {
    expect(helpers.pageForPath('/%E0%A4%A')).toBeUndefined();
    expect(helpers.pageForPath('/quickstart%')).toBeUndefined();
  });

  it('finds no page for a Markdown copy or an unknown path', () => {
    expect(helpers.pageForPath('/quickstart.md')).toBeUndefined();
    expect(helpers.pageForPath('/nothing-here')).toBeUndefined();
  });

  it('decodes a percent-encoded segment', () => {
    expect(helpers.pageForPath('/%71uickstart')?.url).toBe('/quickstart');
  });
});

describe('findPage', () => {
  it('finds a page by its path, and a single name by the end of an address', () => {
    expect(helpers.findPage(['run', 'deploy'])?.url).toBe('/run/deploy');
    expect(helpers.findPage(['deploy'])?.url).toBe('/run/deploy');
    expect(helpers.findPage(['getItem'])?.url).toBe('/reference/api/items/getItem');
  });

  it('finds none when two pages at the same depth end in the name, and none for an unknown name', () => {
    const twice = fakeSource([...source.getPages().filter((p) => p.url !== '/run/deploy'),
      { ...source.getPage(['quickstart'])!, url: '/a/same', slugs: ['a', 'same'] },
      { ...source.getPage(['quickstart'])!, url: '/b/same', slugs: ['b', 'same'] },
    ] as never);
    expect(createSourceHelpers(twice).findPage(['same'])).toBeUndefined();
    expect(helpers.findPage(['nothing'])).toBeUndefined();
  });

  it('takes the page nearest the root when two end in the name', () => {
    const nested = fakeSource([
      { ...source.getPage(['quickstart'])!, url: '/same', slugs: ['same'] },
      { ...source.getPage(['quickstart'])!, url: '/a/b/same', slugs: ['a', 'b', 'same'] },
    ] as never);
    // An exact path is not a single name, so the one-segment page is found by the exact lookup.
    expect(createSourceHelpers(nested).findPage(['same'])?.url).toBe('/same');
  });
});

describe('getLLMText', () => {
  it('writes the title and address, the description, then the body', async () => {
    expect(await helpers.getLLMText(source.getPage(['quickstart'])!)).toBe(
      '# Quickstart (/quickstart)\n\nMake a key and deploy.\n\nMake a key, then deploy.',
    );
  });

  it('writes a generated page as its title and description, with no lead of its own', async () => {
    expect(await helpers.getLLMText(source.getPage(['reference', 'api', 'items', 'getItem'])!)).toBe(
      '# Get an item (/reference/api/items/getItem)\n\nGets one item by its id.',
    );
  });

  it('lets the site change the body and add lines before it', async () => {
    const own = createSourceHelpers(source, {
      transformText: (page, text) => (page.url === '/quickstart' ? text.toUpperCase() : text),
      preamble: (page) => {
        const identifier = (page.data as { identifier?: string }).identifier;
        return identifier ? `Identifier: \`${identifier}\`\n\n` : '';
      },
    });
    expect(await own.getLLMText(source.getPage(['quickstart'])!)).toContain('MAKE A KEY, THEN DEPLOY.');
    expect(await own.getLLMText(source.getPage(['run', 'deploy'])!)).toBe(
      '# Deploy (/run/deploy)\n\nIdentifier: `deploy.run`\n\nDeploy the server with one command.',
    );
  });
});

describe('markdownResponse', () => {
  it('serves the copy as text/markdown with the headers the caller adds', async () => {
    const response = await helpers.markdownResponse(source.getPage([])!, { Vary: 'Accept' });
    expect(response.headers.get('Content-Type')).toBe('text/markdown');
    expect(response.headers.get('Vary')).toBe('Accept');
    expect(await response.text()).toBe('# Welcome (/)\n\nStart here.\n\nWelcome to the example docs.');
  });
});

describe('getLlmsFullText', () => {
  it('holds the written pages in the sidebar\'s order, and leaves out a generated page', async () => {
    const text = await helpers.getLlmsFullText();
    const headings = text.split('\n').filter((line) => line.startsWith('# '));
    expect(headings).toEqual(['# Welcome (/)', '# Quickstart (/quickstart)', '# Deploy (/run/deploy)']);
  });

  it('takes the site\'s own rule for which pages it holds, and puts a page outside the tree last', async () => {
    const extra = { ...source.getPage(['quickstart'])!, url: '/orphan', slugs: ['orphan'] };
    const own = createSourceHelpers(fakeSource([...source.getPages(), extra] as never), {
      inLlmsFull: (page) => page.url !== '/quickstart',
    });
    const headings = (await own.getLlmsFullText()).split('\n').filter((line) => line.startsWith('# '));
    expect(headings).toEqual(['# Welcome (/)', '# Deploy (/run/deploy)', '# Get an item (/reference/api/items/getItem)', '# Quickstart (/orphan)']);
  });
});
