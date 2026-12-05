import { remarkHeading } from 'fumadocs-core/mdx-plugins/remark-heading';
import { remarkStructure, type StructuredData } from 'fumadocs-core/mdx-plugins/remark-structure';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';
import { searchRecords } from './search-records';

async function structure(mdx: string): Promise<StructuredData> {
  const processor = unified().use(remarkParse).use(remarkMdx).use(remarkGfm).use(remarkHeading).use(remarkStructure);
  const file = { value: mdx, data: {} as { structuredData?: StructuredData } };
  await processor.run(processor.parse(mdx), file as never);
  return file.data.structuredData!;
}

const texts = (data: StructuredData) => data.contents.map((record) => record.content);

describe('searchRecords of the structured data Fumadocs writes', () => {
  const words = ['## Words', '', 'Intro.', '', '| Word | Means |', '| --- | --- |', '| item | A record |', '| type | What an item is |'].join('\n');

  it('shows what Fumadocs writes: each row is a Markdown table that repeats its header', async () => {
    const records = (await structure(words)).contents.filter((record) => record.table);
    expect(records.map((record) => record.content.split('\n')[0].replace(/\s+/g, ' '))).toEqual(['| Word | Means |', '| Word | Means |']);
  });

  it('writes each table cell as a record, and each header once', async () => {
    expect(texts(searchRecords(await structure(words)))).toEqual(['Intro.', 'Word', 'Means', 'item', 'A record', 'type', 'What an item is']);
  });

  it('keeps the heading and table of each cell', async () => {
    const [, ...cells] = searchRecords(await structure(words)).contents;
    expect(cells.every((record) => record.heading === 'words' && record.table === 'table-0')).toBe(true);
  });

  it('numbers each table apart and gives each its own header', async () => {
    const page = [words, '', '| A | B |', '| - | - |', '| x | y |'].join('\n');
    const cells = searchRecords(await structure(page)).contents.filter((record) => record.table === 'table-1');
    expect(cells.map((record) => record.content)).toEqual(['A', 'B', 'x', 'y']);
  });

  it('keeps an escaped pipe inside its cell', async () => {
    const page = ['| Operator | Means |', '| --- | --- |', '| `a \\| b` | Either |'].join('\n');
    expect(texts(searchRecords(await structure(page)))).toEqual(['Operator', 'Means', '`a | b`', 'Either']);
  });

  it('drops an empty cell', async () => {
    const page = ['| A | B |', '| - | - |', '| x |  |'].join('\n');
    expect(texts(searchRecords(await structure(page)))).toEqual(['A', 'B', 'x']);
  });

  it('writes a component Fumadocs keeps as its text, not its tag', async () => {
    const page = ['## Start', '', '<Card title="Go" href="/go">Begin **here**.</Card>', '', '<File name="a.ts" />', '', 'After.'].join('\n');
    const raw = await structure(page);
    expect(texts(raw)).toContain('<Card title="Go" href="/go">Begin **here**.</Card>');
    expect(texts(searchRecords(raw))).toEqual(['Begin **here**.', 'After.']);
  });

  it('writes a component in a table cell as its text', async () => {
    const page = ['| Name | Mark |', '| - | - |', '| a | <Card title="x">Ok</Card> |'].join('\n');
    expect(texts(searchRecords(await structure(page)))).toEqual(['Name', 'Mark', 'a', 'Ok']);
  });

  it('leaves records that are already one cell each as they are', async () => {
    const once = searchRecords(await structure(words));
    expect(searchRecords(once)).toEqual(once);
  });

  it('leaves a page without tables or components as it is', async () => {
    const page = ['# Title', '', 'A paragraph with `<id>` and a <b>tag</b>.', '', '> A quote.'].join('\n');
    const raw = await structure(page);
    expect(searchRecords(raw)).toEqual(raw);
  });
});
