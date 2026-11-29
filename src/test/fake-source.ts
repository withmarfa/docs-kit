import type * as PageTree from 'fumadocs-core/page-tree';
import type { SearchPage, SearchSource } from '../lib/search';

type Structured = { headings: { id: string; content: string }[]; contents: { heading?: string; content: string }[] };

export type FakePage = SearchPage & {
  data: {
    title: string;
    description?: string;
    getText?: (kind: 'processed') => Promise<string>;
    structuredData: Structured;
    kind?: string;
    identifier?: string;
  };
};

/** A written page: it has Markdown of its own, and its text is searchable. */
export function written(path: string, title: string, body: string, extra: Partial<FakePage['data']> = {}): FakePage {
  const slugs = path === 'index' ? [] : path.split('/');
  return {
    url: `/${slugs.join('/')}`,
    slugs,
    path: `${path}.mdx`,
    type: 'docs',
    data: {
      title,
      getText: async () => body,
      structuredData: { headings: [], contents: [{ content: body }] },
      ...extra,
    },
  };
}

/** A generated page: no Markdown of its own, only a title and a description. */
export function generated(path: string, title: string, description: string): FakePage {
  const slugs = path.split('/');
  return {
    url: `/${slugs.join('/')}`,
    slugs,
    path: `${path}.json`,
    type: 'openapi',
    data: { title, description, structuredData: { headings: [], contents: [{ content: description }] } },
  };
}

const page = (name: string, url: string): PageTree.Item => ({ type: 'page', name, url });

/** The tree the pages below sit in: three tabs, one with a separator and one with a group of generated pages. */
export const tree = {
  name: 'Docs',
  children: [
    { type: 'folder', name: 'Home', index: page('Welcome', '/'), children: [page('Quickstart', '/quickstart')] },
    {
      type: 'folder',
      name: 'Run',
      children: [{ type: 'separator', name: 'Deploying' }, page('Deploy', '/run/deploy')],
    },
    {
      type: 'folder',
      name: 'Reference',
      children: [
        {
          type: 'folder',
          name: 'Items',
          children: [page('Get an item', '/reference/api/items/getItem')],
        },
      ],
    },
  ],
} as PageTree.Root;

export const pages: FakePage[] = [
  written('index', 'Welcome', 'Welcome to the example docs.', { description: 'Start here.' }),
  written('quickstart', 'Quickstart', 'Make a key, then deploy.', { description: 'Make a key and deploy.' }),
  written('run/deploy', 'Deploy', 'Deploy the server with one command.', { identifier: 'deploy.run' }),
  generated('reference/api/items/getItem', 'Get an item', 'Gets one item by its id.'),
];

/** A source of the shape a Fumadocs `loader()` has, over the pages above or the ones given. */
export function fakeSource(list: FakePage[] = pages): SearchSource {
  return {
    getPages: () => list,
    getPage: (slugs) => list.find((p) => p.slugs.join('/') === slugs.join('/')),
    getPageTree: () => tree,
  };
}
