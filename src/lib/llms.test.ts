import { remarkLLMs } from 'fumadocs-core/mdx-plugins/remark-llms';
import { applyMdxPreset, remarkInclude } from 'fumadocs-mdx/config';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified, type Plugin } from 'unified';
import { afterAll, describe, expect, it } from 'vitest';
import { llmsCopy, type LlmsConfig } from './llms';

async function copy(mdx: string, config?: LlmsConfig, before: Plugin[] = []): Promise<string> {
  const llms = llmsCopy(config);
  const processor = unified().use(remarkParse).use(remarkMdx).use(remarkGfm);
  for (const plugin of before) processor.use(plugin as never);
  processor
    .use(llms.plugin)
    .use(remarkLLMs, { ...llms.options, _data: true, headingIds: false })
    .use(function () {
      this.compiler = () => '';
    });
  const file = await processor.process(mdx);
  return String(file.data.markdown).trim();
}

describe('the components the kit knows', () => {
  it('keeps the content of a wrapper and drops the wrapper', async () => {
    expect(await copy('<Steps>\n<Step>\nDo one thing.\n</Step>\n<Step>\nDo the next.\n</Step>\n</Steps>')).toBe('Do one thing.\n\nDo the next.');
  });

  it('keeps the headings of steps written in Markdown, each with its text', async () => {
    const text = await copy('<Steps>\n\n### Make a key\n\nOpen settings.\n\n### Sync\n\nRun `sync`.\n\n</Steps>');
    expect(text).toBe('### Make a key\n\nOpen settings.\n\n### Sync\n\nRun `sync`.');
  });

  it('writes a tab under its label', async () => {
    const text = await copy('<Tabs items={["a"]}>\n<Tab value="npm">\nUse npm.\n</Tab>\n</Tabs>');
    expect(text).toBe('**npm**\n\nUse npm.');
  });

  it('writes a card as a link, an accordion under its title, and a callout as a quote', async () => {
    expect(await copy('<Cards>\n<Card title="Start" href="/start">\nBegin here.\n</Card>\n</Cards>')).toBe('- [Start](/start): Begin here.');
    expect(await copy('<Accordion title="Why">\nBecause.\n</Accordion>')).toBe('**Why**\n\nBecause.');
    expect(await copy('<Callout title="Note">\nBe careful.\n</Callout>')).toBe('> **Note.** Be careful.');
    expect(await copy('<Callout title="Note">\n```sh\nexample run\n```\n</Callout>')).toBe('> **Note.**\n>\n> ```sh\n> example run\n> ```');
  });

  it('writes a terminal as its command, then its output under a label', async () => {
    const text = await copy('<Terminal>\n```sh\nexample run\n```\n\n```text\ndone\n```\n</Terminal>');
    expect(text).toBe('```sh\nexample run\n```\n\nOutput:\n\n```text\ndone\n```');
  });

  it('writes a file tree as indented lines, folders ending in a slash', async () => {
    const text = await copy('<Files>\n<Folder name="src">\n<File name="a.ts" />\n</Folder>\n<File name="README.md" />\n</Files>');
    expect(text).toBe('```text\nsrc/\n  a.ts\nREADME.md\n```');
  });
});

describe('a component the kit does not know', () => {
  it('writes its label as a Figure line', async () => {
    expect(await copy('<Diagram label="Two servers share one library." />')).toBe('Figure: Two servers share one library.');
  });

  it('leaves it out when it has no label', async () => {
    const text = await copy('Before.\n\n<Diagram />\n\nAfter.');
    expect(text).not.toContain('Diagram');
    expect(text).toBe('Before.\n\nAfter.');
  });
});

describe('a site\'s own configuration', () => {
  it('treats the wrappers it names as wrappers', async () => {
    expect(await copy('<Group>\nInside.\n</Group>', { wrappers: ['Group'] })).toBe('Inside.');
  });

  it('adds a rewrite for a component of its own', async () => {
    const text = await copy('<Badge tone="new" />', { rewrites: { Badge: ({ attribute }) => `Badge: ${attribute('tone')}` } });
    expect(text).toBe('Badge: new');
  });

  it('lets its rewrite win over the kit\'s of the same name', async () => {
    const text = await copy('<Callout title="Note">\nBe careful.\n</Callout>', {
      rewrites: { Callout: ({ attribute, inner }) => `NOTE ${attribute('title')}: ${inner()}` },
    });
    expect(text).toBe('NOTE Note: Be careful.');
  });

  it('lets its rewrite win over a Figure label', async () => {
    const text = await copy('<Diagram label="Shown." />', { rewrites: { Diagram: () => 'Own diagram.' } });
    expect(text).toBe('Own diagram.');
  });
});

describe('a fenced block with a note or a status', () => {
  it('writes the note before the fence, after the title', async () => {
    const text = await copy('```json title="Response" note="Server-sent events"\n{}\n```');
    expect(text).toBe('Response (Server-sent events):\n\n```json\n{}\n```');
  });

  it('writes a status as its label', async () => {
    expect(await copy('```json title="Response" status="200"\n{}\n```')).toBe('Response (200 OK):\n\n```json\n{}\n```');
  });

  it('leaves an ordinary fence as it is', async () => {
    expect(await copy('```sh title="Run"\nexample\n```')).toBe('```sh title="Run"\nexample\n```');
  });
});

describe('a table', () => {
  it('is written without padding to its column widths', async () => {
    const text = await copy('| Name | Meaning |\n| --- | --- |\n| `a` | The first setting in the list. |');
    expect(text).toBe('| Name | Meaning |\n| - | - |\n| `a` | The first setting in the list. |');
  });
});

describe('a fenced block with notation comments', () => {
  it('drops the comments that mark lines and keeps the code', async () => {
    const text = await copy('```ts\nconst a = 1; // [!code highlight]\nconst b = 2; // [!code ++]\nconst c = 3; // [!code --]\n```');
    expect(text).toBe('```ts\nconst a = 1;\nconst b = 2;\nconst c = 3;\n```');
  });

  it('drops a line that held only a comment, in the comment syntax of the language', async () => {
    expect(await copy('```sh\n# [!code highlight]\nexample run\n```')).toBe('```sh\nexample run\n```');
    expect(await copy('```html\n<p>a</p> <!-- [!code ++] -->\n```')).toBe('```html\n<p>a</p>\n```');
    expect(await copy('```css\na { color: red; } /* [!code highlight] */\n```')).toBe('```css\na { color: red; }\n```');
  });

  it('drops a ranged or word notation and keeps an ordinary comment', async () => {
    const text = await copy('```ts\n// keep this\nconst a = 1; // [!code highlight:2]\nconst b = 2; // [!code word:b]\n```');
    expect(text).toBe('```ts\n// keep this\nconst a = 1;\nconst b = 2;\n```');
  });

  it('drops them from a block with a note, and from a terminal', async () => {
    expect(await copy('```json title="Response" status="200"\n{} // [!code ++]\n```')).toBe('Response (200 OK):\n\n```json\n{}\n```');
    const text = await copy('<Terminal>\n```sh\nexample run # [!code highlight]\n```\n\n```text\ndone\n```\n</Terminal>');
    expect(text).toBe('```sh\nexample run\n```\n\nOutput:\n\n```text\ndone\n```');
  });
});

describe('a page written the way the copy reads it', () => {
  it('keeps a rewrite inside a list item and a quote under their markers', async () => {
    expect(await copy('- item\n\n  <Callout title="Note">\n  Be careful.\n\n  Second.\n  </Callout>\n')).toBe('- item\n\n  > **Note.** Be careful.\n  >\n  > Second.');
    expect(await copy('> <Callout title="Note">\n> Quote.\n> </Callout>')).toBe('> > **Note.** Quote.');
  });

  it('writes a fenced block in a list item under the list', async () => {
    expect(await copy('- list\n\n  ```ts\n  a // [!code ++]\n  ```')).toBe('- list\n\n  ```ts\n  a\n  ```');
  });

  it('writes a fence that holds a fence with a longer one', async () => {
    expect(await copy('````md title="Page" note="Shown"\n```ts\ninner\n```\n````')).toBe('Page (Shown):\n\n````md\n```ts\ninner\n```\n````');
  });

  it('writes components nested in each other, and one written on a line of text', async () => {
    const text = await copy('<Steps>\n\n### One\n\n<Tabs items={["a"]}>\n<Tab value="a">\nA text\n</Tab>\n</Tabs>\n\n</Steps>');
    expect(text).toBe('### One\n\n**a**\n\nA text');
    expect(await copy('See <Card title="c" href="/h">the *body*</Card> now.')).toBe('See - [c](/h): the *body* now.');
  });

  it('writes a padded table without padding, and keeps the alignment of its columns', async () => {
    expect(await copy('| A | B |\n| ---- | ---- |\n| padded      | x  |')).toBe('| A | B |\n| - | - |\n| padded | x |');
    expect(await copy('| A | B | C |\n| :-- | :-: | --: |\n| 1 | 2 | 3 |')).toBe('| A | B | C |\n| :- | :-: | -: |\n| 1 | 2 | 3 |');
  });

  it('writes a component in a table cell as the cell\'s text', async () => {
    const text = await copy('| A | B |\n| - | - |\n| <Badge /> x | <Note label="Shown." /> |');
    expect(text).toBe('| A | B |\n| - | - |\n| x | Figure: Shown. |');
  });

  it('leaves out the imports of a page and keeps its other text', async () => {
    expect(await copy('import X from "./x"\n\nBefore.')).toBe('Before.');
  });
});

const folders: string[] = [];

afterAll(async () => {
  await Promise.all(folders.map((folder) => rm(folder, { recursive: true, force: true })));
});

// In the order of Fumadocs's own loader: the includes, the preset's plugins, the kit's, then the copy.
async function built(mdx: string, config?: LlmsConfig, files: Record<string, string> = {}): Promise<string> {
  const site = await mkdtemp(path.join(tmpdir(), 'docs-kit-llms-'));
  folders.push(site);
  for (const [name, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(site, name)), { recursive: true });
    await writeFile(path.join(site, name), content);
  }
  const llms = llmsCopy(config);
  const options = await applyMdxPreset({ remarkPlugins: (plugins) => [...plugins, llms.plugin] })('bundler');
  const processor = unified().use(remarkParse).use(remarkMdx).use(remarkInclude);
  for (const plugin of options.remarkPlugins ?? []) {
    if (Array.isArray(plugin)) processor.use(plugin[0] as never, plugin[1] as never);
    else processor.use(plugin as never);
  }
  processor
    .use(remarkLLMs, { ...llms.options, _data: true })
    .use(function () {
      this.compiler = () => '';
    });
  const file = await processor.process({ value: mdx, path: path.join(site, 'content/page.mdx'), cwd: site });
  return String(file.data.markdown).trim();
}

describe('through the Fumadocs preset', () => {
  // An update to fumadocs-core that drops one of the kit's rewrites makes this fail.
  const page = [
    '# Setup',
    '',
    '<Callout title="Note">',
    'Back up first.',
    '</Callout>',
    '',
    '<Steps>',
    '',
    '### Install',
    '',
    '<Tabs items={["npm", "pnpm"]}>',
    '<Tab value="npm">',
    '```sh',
    'npm install example # [!code highlight]',
    '```',
    '</Tab>',
    '<Tab value="pnpm">',
    '```sh',
    'pnpm add example',
    '```',
    '</Tab>',
    '</Tabs>',
    '',
    '</Steps>',
    '',
    '<Cards>',
    '<Card title="Start" href="/start">',
    'Begin here.',
    '</Card>',
    '</Cards>',
    '',
    '<Accordions>',
    '<Accordion title="Why">',
    'Because.',
    '</Accordion>',
    '</Accordions>',
    '',
    '<Terminal>',
    '```sh',
    'example run',
    '```',
    '',
    '```text',
    'done',
    '```',
    '</Terminal>',
    '',
    '<Files>',
    '<Folder name="src">',
    '<File name="a.ts" />',
    '</Folder>',
    '</Files>',
    '',
    '<Diagram label="Two servers share one library." />',
    '',
    '<Diagram />',
    '',
    '```json title="Response" status="200"',
    '{} // [!code ++]',
    '```',
    '',
    '| Name | Meaning |',
    '| ---------- | ------------- |',
    '| `a` | The first setting. |',
  ].join('\n');

  it('writes every rewrite and header of the kit, and an unpadded table', async () => {
    expect(await built(page)).toBe(
      [
        '# Setup [#setup]',
        '',
        '> **Note.** Back up first.',
        '',
        '### Install [#install]',
        '',
        '**npm**',
        '',
        '```sh',
        'npm install example',
        '```',
        '',
        '**pnpm**',
        '',
        '```sh',
        'pnpm add example',
        '```',
        '',
        '- [Start](/start): Begin here.',
        '',
        '**Why**',
        '',
        'Because.',
        '',
        '```sh',
        'example run',
        '```',
        '',
        'Output:',
        '',
        '```text',
        'done',
        '```',
        '',
        '```text',
        'src/',
        '  a.ts',
        '```',
        '',
        'Figure: Two servers share one library.',
        '',
        'Response (200 OK):',
        '',
        '```json',
        '{}',
        '```',
        '',
        '| Name | Meaning |',
        '| - | - |',
        '| `a` | The first setting. |',
      ].join('\n'),
    );
  });

  it('writes a site\'s own rewrite', async () => {
    expect(await built('Use <Icon name="gear" /> to open it.', { rewrites: { Icon: ({ attribute }) => `the ${attribute('name')} icon` } })).toBe(
      'Use the gear icon to open it.',
    );
  });
});

describe('a page that includes another file', () => {
  const files = {
    'content/shared/fields.md': [
      '## Fields',
      '',
      '| Field   | Meaning       |',
      '| ------- | ------------- |',
      '| `name`  | What it is.   |',
      '',
      '```sh title="Run" status="200"',
      'example run # [!code highlight]',
      '```',
      '',
    ].join('\n'),
    'src/generated/jobs.md': ['| Job | Runs |', '| --- | --- |', '| `sweep` | Daily. |', ''].join('\n'),
    'content/shared/snippet.ts': 'export const a = 1;\n',
  };

  it('writes the included content in place of the tag, with every rewrite applied', async () => {
    const page = [
      '# Page',
      '',
      'Some text before the include, long enough to push the include well past the start of the file.',
      '',
      '<include>./shared/fields.md</include>',
      '',
      'After the include.',
    ].join('\n');
    expect(await built(page, undefined, files)).toBe(
      [
        '# Page [#page]',
        '',
        'Some text before the include, long enough to push the include well past the start of the file.',
        '',
        '## Fields [#fields]',
        '',
        '| Field | Meaning |',
        '| - | - |',
        '| `name` | What it is. |',
        '',
        'Run (200 OK):',
        '',
        '```sh',
        'example run',
        '```',
        '',
        'After the include.',
      ].join('\n'),
    );
  });

  it('resolves an include from the site folder with `cwd`, and keeps the text around it intact', async () => {
    const page = ['# Page', '', 'Jobs:', '', '<include cwd>src/generated/jobs.md</include>', '', 'Then more text, which must not be cut or moved.'].join('\n');
    expect(await built(page, undefined, files)).toBe(
      ['# Page [#page]', '', 'Jobs:', '', '| Job | Runs |', '| - | - |', '| `sweep` | Daily. |', '', 'Then more text, which must not be cut or moved.'].join('\n'),
    );
  });

  it('writes an include inside a component, and a file that is not Markdown as a fenced block', async () => {
    const page = ['<Callout title="Note">', '<include>./shared/snippet.ts</include>', '</Callout>', '', '<Steps>', '', '<include cwd>src/generated/jobs.md</include>', '', '</Steps>'].join('\n');
    expect(await built(page, undefined, files)).toBe(
      ['> **Note.**', '>', '> ```ts', '> export const a = 1;', '> ```', '', '| Job | Runs |', '| - | - |', '| `sweep` | Daily. |'].join('\n'),
    );
  });

  it('writes components of an included file, and two includes of one file', async () => {
    const withTabs = {
      'content/shared/tabs.mdx': '<Tabs items={["a"]}>\n<Tab value="a">\nIn the include.\n</Tab>\n</Tabs>\n',
    };
    const page = ['<include>./shared/tabs.mdx</include>', '', 'Between.', '', '<include>./shared/tabs.mdx</include>'].join('\n');
    expect(await built(page, undefined, withTabs)).toBe(['**a**', '', 'In the include.', '', 'Between.', '', '**a**', '', 'In the include.'].join('\n'));
  });
});

describe('a node another plugin adds', () => {
  type Cell = { type: string; children: { type: string; value?: string }[] };
  const icons = () => (tree: { children: { type: string; children?: { children?: Cell[] }[] }[] }): void => {
    for (const table of tree.children.filter((node) => node.type === 'table')) {
      for (const row of table.children ?? []) {
        for (const cell of row.children ?? []) {
          const [first] = cell.children;
          if (first?.type === 'inlineCode') {
            cell.children = [
              { type: 'mdxJsxTextElement', name: 'Icon', attributes: [{ type: 'mdxJsxAttribute', name: 'markdown', value: first.value }], children: [] } as never,
            ];
          }
        }
      }
    }
  };
  const config: LlmsConfig = { rewrites: { Icon: ({ attribute }) => attribute('markdown') ?? '' } };

  it('writes a table cell from what its children are written as', async () => {
    const text = await copy('| Mark | Name |\n| - | - |\n| `lucide:ticket` | Tickets |', config, [icons as unknown as Plugin]);
    expect(text).toBe('| Mark | Name |\n| - | - |\n| lucide:ticket | Tickets |');
  });
});

describe('a code block that is a tab', () => {
  it('writes the tab as a label, then the fence without its tab attributes', async () => {
    const page = ['```http tab="Code flow"', 'POST /oauth/register', '```', '', '```http tab="Device flow"', 'POST /oauth/device', '```'].join('\n');
    expect(await built(page)).toBe(
      ['**Code flow**', '', '```http', 'POST /oauth/register', '```', '', '**Device flow**', '', '```http', 'POST /oauth/device', '```'].join('\n'),
    );
  });

  it('drops tab-group too, and keeps a title, a note and the notation rewrites', async () => {
    const page = [
      '```bash tab="CLI" tab-group="client" title="Run" note="Needs a key"',
      'marfa items list # [!code highlight]',
      '```',
      '',
      '```ts tab="TypeScript" tab-group="client"',
      'await items.list();',
      '```',
    ].join('\n');
    expect(await built(page)).toBe(
      ['**CLI**', '', 'Run (Needs a key):', '', '```bash', 'marfa items list', '```', '', '**TypeScript**', '', '```ts', 'await items.list();', '```'].join('\n'),
    );
  });

  it('writes the label once for a tab of several blocks, and writes a tab in a list item', async () => {
    const page = ['```sh tab="One"', 'a', '```', '', '```sh tab="One"', 'b', '```', '', '- item', '', '  ```sh tab="In list"', '  c', '  ```'].join('\n');
    expect(await built(page)).toBe(
      ['**One**', '', '```sh', 'a', '```', '', '```sh', 'b', '```', '', '- item', '', '  **In list**', '', '  ```sh', '  c', '  ```'].join('\n'),
    );
  });

  describe('inside a component or a list item', () => {
    const group = (indent = '') =>
      [
        '```bash tab="CLI" tab-group="client" title="Run" note="Needs a key"',
        'marfa run',
        '```',
        '',
        '```http tab="HTTP"',
        'POST /run',
        '```',
      ]
        .map((line) => (line ? indent + line : line))
        .join('\n');
    const written = (indent = '') =>
      ['**CLI**', '', 'Run (Needs a key):', '', '```bash', 'marfa run', '```', '', '**HTTP**', '', '```http', 'POST /run', '```']
        .map((line) => (line ? indent + line : line))
        .join('\n');

    it('writes each label once inside Step', async () => {
      expect(await built(`<Step>\n\n${group()}\n\n</Step>`)).toBe(written());
    });

    it('writes each label once inside Steps and Step, after a heading and before a paragraph', async () => {
      const page = `<Steps>\n<Step>\n\n### Do it\n\n${group()}\n\nThen wait.\n\n</Step>\n</Steps>`;
      expect(await built(page)).toBe(`### Do it [#do-it]\n\n${written()}\n\nThen wait.`);
    });

    it('writes each label once inside a wrapper a site adds', async () => {
      expect(await built(`<Panel>\n\n${group()}\n\n</Panel>`, { wrappers: ['Panel'] })).toBe(written());
    });

    it('writes each label once inside a callout', async () => {
      const text = await built(`<Callout title="Note">\n\n${group()}\n\n</Callout>`);
      expect(text.match(/\*\*CLI\*\*/g)).toHaveLength(1);
      expect(text.match(/\*\*HTTP\*\*/g)).toHaveLength(1);
    });

    it('writes each label once inside a list item', async () => {
      expect(await built(`- item\n\n${group('  ')}`)).toBe(`- item\n\n${written('  ')}`);
    });
  });

  it('writes a tab in an included file', async () => {
    const files = { 'content/shared/tabs.md': '```sh tab="Included"\nrun\n```\n' };
    expect(await built('Before.\n\n<include>./shared/tabs.md</include>', undefined, files)).toBe('Before.\n\n**Included**\n\n```sh\nrun\n```');
  });

  it('keeps the fence as authored where Fumadocs writes the install tabs itself', async () => {
    expect(await built('```npm\nnpm install example\n```')).toBe('```npm\nnpm install example\n```');
  });
});
