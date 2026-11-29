import { remarkLLMs } from 'fumadocs-core/mdx-plugins/remark-llms';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';
import { llmsOptions, type LlmsConfig } from './llms';

/** The Markdown copy of an MDX page, as the build writes it. */
async function copy(mdx: string, config?: LlmsConfig): Promise<string> {
  const processor = unified()
    .use(remarkParse)
    .use(remarkMdx)
    .use(remarkGfm)
    .use(remarkLLMs, { ...llmsOptions(config), _data: true, headingIds: false })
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
    expect(text.replace(/\s+/g, ' ')).toBe('Before. After.');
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
