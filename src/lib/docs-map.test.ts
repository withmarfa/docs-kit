import { describe, expect, it } from 'vitest';
import { fakeSource, pages } from '../test/fake-source';
import { createIndexBuilders } from './docs-map';
import { createSourceHelpers } from './source';

const source = fakeSource();
const helpers = createSourceHelpers(source);
const header = ['# Example', '', '> Example docs.', ''];
const make = (extra: Partial<Parameters<typeof createIndexBuilders>[0]> = {}) =>
  createIndexBuilders({ source, siteUrl: 'https://docs.example.com/', ...helpers, ...extra });

describe('docsMap', () => {
  const lines = make().docsMap(header).split('\n');

  it('starts with the header the site wrote', () => {
    expect(lines.slice(0, 4)).toEqual(header);
  });

  it('lists each tab as an H2, in the sidebar\'s order', () => {
    expect(lines.filter((line) => line.startsWith('## '))).toEqual(['## Home', '## Run', '## Reference']);
  });

  it('puts a folder\'s landing page first, with the folder\'s pages after it', () => {
    const home = lines.slice(lines.indexOf('## Home'), lines.indexOf('## Run'));
    expect(home).toContain('- [Welcome](/): Start here.');
    expect(home).toContain('- [Quickstart](/quickstart): Make a key and deploy.');
    expect(home.indexOf('- [Welcome](/): Start here.')).toBeLessThan(home.indexOf('- [Quickstart](/quickstart): Make a key and deploy.'));
  });

  it('makes a separator a heading, and links every page to its HTML address', () => {
    const run = lines.slice(lines.indexOf('## Run'), lines.indexOf('## Reference'));
    expect(run).toContain('### Deploying');
    expect(run).toContain('- [Deploy](/run/deploy)');
  });

  it('names a folder with no landing page as a label with its pages nested', () => {
    const reference = lines.slice(lines.indexOf('## Reference'));
    expect(reference).toContain('- Items');
    expect(reference).toContain('  - [Get an item](/reference/api/items/getItem): Gets one item by its id.');
  });
});

describe('llmsTxt', () => {
  const lines = make().llmsTxt(header).split('\n');

  it('links a page with Markdown to its absolute Markdown copy', () => {
    expect(lines).toContain('- [Welcome](https://docs.example.com/index.md): Start here.');
    expect(lines).toContain('- [Deploy](https://docs.example.com/run/deploy.md)');
  });

  it('links a generated page to its absolute HTML address, with no Markdown copy of its own', () => {
    expect(lines).toContain('  - [Get an item](https://docs.example.com/reference/api/items/getItem): Gets one item by its id.');
  });
});

describe('options', () => {
  it('lists a folder the site names as a group under an H3, instead of nesting it', () => {
    const text = make({ isGroupFolder: (node): node is never => node.type === 'folder' && node.name === 'Items' }).docsMap(header);
    const lines = text.split('\n');
    expect(lines).toContain('### Items');
    expect(lines).toContain('- [Get an item](/reference/api/items/getItem): Gets one item by its id.');
    expect(lines).not.toContain('- Items');
  });

  it('lists the tree the site reshaped', () => {
    const text = make({
      transformTree: (tree) => ({ ...tree, children: tree.children.filter((node) => node.name !== 'Run') }),
    }).docsMap(header);
    expect(text).not.toContain('## Run');
    expect(text).toContain('## Home');
  });

  it('falls back to the tree\'s name for a page the source does not hold', () => {
    const text = createIndexBuilders({
      source: fakeSource(pages.filter((page) => page.url !== '/quickstart')),
      siteUrl: 'https://docs.example.com',
      ...helpers,
    }).docsMap([]);
    expect(text).toContain('- [Quickstart](/quickstart)');
  });
});
