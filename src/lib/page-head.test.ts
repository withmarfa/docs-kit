import { describe, expect, it } from 'vitest';
import { canonicalUrl, withoutTrailingSlash } from './canonical';
import { headTitle, pageHead } from './page-head';

const site = { name: 'Example Docs', url: 'https://docs.example.com' };

describe('pageHead', () => {
  it('gives the title, description, canonical address and Markdown copy', () => {
    const head = pageHead(site, { title: 'Overview', description: 'Start here.', url: '/quickstart', markdownUrl: '/quickstart.md' });
    expect(head.links).toEqual([
      { rel: 'canonical', href: 'https://docs.example.com/quickstart' },
      { rel: 'alternate', type: 'text/markdown', href: '/quickstart.md' },
    ]);
    expect(head.meta).toEqual([
      { title: 'Overview | Example Docs' },
      { name: 'description', content: 'Start here.' },
      { property: 'og:description', content: 'Start here.' },
      { property: 'og:title', content: 'Overview' },
      { property: 'og:url', content: 'https://docs.example.com/quickstart' },
    ]);
  });

  it('drops backticks from the description and leaves out an empty one', () => {
    const withCode = pageHead(site, { title: 'T', description: 'Use `x`.', url: '/t', markdownUrl: '/t.md' });
    expect(withCode.meta[1]).toEqual({ name: 'description', content: 'Use x.' });
    expect(withCode.meta[2]).toEqual({ property: 'og:description', content: 'Use x.' });
    const empty = pageHead(site, { title: 'T', description: '', url: '/t', markdownUrl: '/t.md' }).meta;
    expect(empty.map((tag) => ('name' in tag ? tag.name : 'property' in tag ? tag.property : 'title'))).toEqual([
      'title',
      'og:title',
      'og:url',
    ]);
  });

  it('adds nothing for a page that does not exist', () => {
    expect(pageHead(site, undefined)).toEqual({ meta: [], links: [] });
  });

  it('builds the canonical address on the site it is given', () => {
    const head = pageHead({ name: 'Other', url: 'https://other.example.org' }, { title: 'T', description: '', url: '/t/', markdownUrl: '/t.md' });
    expect(head.links[0]).toEqual({ rel: 'canonical', href: 'https://other.example.org/t' });
  });
});

describe('headTitle', () => {
  it('names a page by its headTitle, with the site name after it unless it leads', () => {
    expect(headTitle(site, { title: 'Overview', headTitle: 'Run overview' })).toEqual({
      title: 'Run overview | Example Docs',
      ogTitle: 'Run overview',
    });
    expect(headTitle(site, { title: 'Overview', headTitle: 'Example Docs: a shared data layer' })).toEqual({
      title: 'Example Docs: a shared data layer',
      ogTitle: 'Example Docs: a shared data layer',
    });
    const head = pageHead(site, { title: 'Overview', headTitle: 'Run overview', description: '', url: '/run', markdownUrl: '/run.md' });
    expect(head.meta).toContainEqual({ property: 'og:title', content: 'Run overview' });
  });

  it('leaves the suffix off only when the title starts with the whole site name', () => {
    expect(headTitle(site, { title: 'Example Docs' }).title).toBe('Example Docs');
    expect(headTitle(site, { title: 'Example Docs: a shared data layer' }).title).toBe('Example Docs: a shared data layer');
    expect(headTitle(site, { title: 'Example Docs, for owners' }).title).toBe('Example Docs, for owners');
    expect(headTitle(site, { title: 'Example DocsEditor' }).title).toBe('Example DocsEditor | Example Docs');
    expect(headTitle({ name: 'InkKit' }, { title: 'InkKitEditor' }).title).toBe('InkKitEditor | InkKit');
    expect(headTitle({ name: 'C++ (kit)' }, { title: 'C++ (kit) guide' }).title).toBe('C++ (kit) guide');
  });

  it('falls back to the title when there is no headTitle', () => {
    expect(headTitle(site, { title: 'Overview' })).toEqual({ title: 'Overview | Example Docs', ogTitle: 'Overview' });
  });
});

describe('canonicalUrl', () => {
  it.each([
    ['/', 'https://docs.example.com/'],
    ['', 'https://docs.example.com/'],
    ['/run/deploy', 'https://docs.example.com/run/deploy'],
    ['/run/deploy/', 'https://docs.example.com/run/deploy'],
    ['/run/deploy//', 'https://docs.example.com/run/deploy'],
  ])('gives %s as %s', (path, url) => {
    expect(canonicalUrl('https://docs.example.com', path)).toBe(url);
  });

  it('accepts a site address with a trailing slash', () => {
    expect(canonicalUrl('https://docs.example.com/', '/a')).toBe('https://docs.example.com/a');
  });

  it('keeps the root as a single slash', () => {
    expect(withoutTrailingSlash('/')).toBe('/');
    expect(withoutTrailingSlash('///')).toBe('/');
  });

  it('trims a long run of slashes followed by more path in linear time', () => {
    const path = `${'/'.repeat(200_000)}x`;
    const started = performance.now();
    expect(withoutTrailingSlash(path)).toBe(path);
    expect(withoutTrailingSlash(`/a${'/'.repeat(200_000)}`)).toBe('/a');
    expect(performance.now() - started).toBeLessThan(500);
  });
});
