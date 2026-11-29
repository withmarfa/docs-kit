import { describe, expect, it } from 'vitest';
import { labelTable, rehypeTableLabels, type HastNode } from './table-labels';

const cell = (tagName: string, value: string): HastNode => ({
  type: 'element',
  tagName,
  properties: {},
  children: [{ type: 'text', value }],
});
const row = (tagName: string, values: string[]): HastNode => ({
  type: 'element',
  tagName: 'tr',
  children: values.map((value) => cell(tagName, value)),
});
const table = (head: string[], ...rows: string[][]): HastNode => ({
  type: 'element',
  tagName: 'table',
  children: [
    { type: 'element', tagName: 'thead', children: [row('th', head)] },
    { type: 'element', tagName: 'tbody', children: rows.map((values) => row('td', values)) },
  ],
});
const labels = (node: HastNode) =>
  (node.children?.[1]?.children ?? []).map((r) => (r.children ?? []).map((c) => c.properties?.dataLabel));

describe('labelTable', () => {
  it('labels every cell after the first with its column name', () => {
    const node = table(['Variable', 'What it does', 'Default'], ['A', 'Sets a', 'None']);
    labelTable(node);
    expect(labels(node)).toEqual([[undefined, 'What it does', 'Default']]);
  });

  it('labels the second cell of a two-column table, and never the first', () => {
    const node = table(['InkKit does', 'Your app does, through'], ['Edits text', 'The `load` call']);
    labelTable(node);
    expect(labels(node)).toEqual([[undefined, 'Your app does, through']]);
  });

  it('skips a column with an empty header', () => {
    const node = table(['Name', '', 'Kind'], ['a', 'b', 'c']);
    labelTable(node);
    expect(labels(node)).toEqual([[undefined, undefined, 'Kind']]);
  });

  it('gives every part of the table its role, so stacking keeps it a table', () => {
    const node = table(['Code', 'Meaning'], ['0', 'Success']);
    labelTable(node);
    const role = (n: HastNode | undefined) => n?.properties?.role;
    const [head, body] = node.children ?? [];
    expect(role(node)).toBe('table');
    expect([role(head), role(body)]).toEqual(['rowgroup', 'rowgroup']);
    expect(role(head?.children?.[0])).toBe('row');
    expect(head?.children?.[0]?.children?.map(role)).toEqual(['columnheader', 'columnheader']);
    expect(role(body?.children?.[0])).toBe('row');
    expect(body?.children?.[0]?.children?.map(role)).toEqual(['cell', 'cell']);
  });
});

describe('rehypeTableLabels', () => {
  const code = (value: string): HastNode => ({
    type: 'element',
    tagName: 'code',
    properties: {},
    children: [{ type: 'text', value }],
  });
  const element = (tagName: string, ...children: HastNode[]): HastNode => ({
    type: 'element',
    tagName,
    properties: {},
    children,
  });
  const marked = (node: HastNode) => node.properties?.dataShort === '';

  it('marks short inline code, in prose and in a table cell, and leaves long code to wrap', () => {
    const short = code('invalid-argument');
    const inCell = code('stale-document');
    const long = code('color-mix(in srgb, CanvasText 18%, transparent)');
    const tree = element(
      'root',
      element('p', short, long),
      { ...table(['A', 'B'], ['x', 'y']), children: [element('tbody', element('tr', element('td', inCell)))] },
    );
    rehypeTableLabels()(tree);
    expect([short, inCell, long].map(marked)).toEqual([true, true, false]);
  });

  it('leaves the code of a code block alone', () => {
    const block = code('pnpm add');
    rehypeTableLabels()(element('root', element('pre', block)));
    expect(marked(block)).toBe(false);
  });
});

describe('breaks in long code in a table', () => {
  const code = (...children: HastNode[]): HastNode => ({
    type: 'element',
    tagName: 'code',
    properties: {},
    children,
  });
  const plain = (value: string): HastNode => ({ type: 'text', value });
  const inCell = (node: HastNode, column = 1): HastNode => {
    const cells = [cell('td', 'name'), cell('td', '')];
    cells[column] = { type: 'element', tagName: 'td', properties: {}, children: [node] };
    return { ...table(['A', 'B'], ['x', 'y']), children: [{ type: 'element', tagName: 'tbody', children: [{ type: 'element', tagName: 'tr', children: cells }] }] };
  };
  const render = (node: HastNode): string =>
    node.type === 'text' ? (node.value ?? '') : node.tagName === 'wbr' ? '|' : (node.children ?? []).map(render).join('');
  const copy = (node: HastNode): string =>
    node.type === 'text' ? (node.value ?? '') : (node.children ?? []).map(copy).join('');

  it('adds a break after each separator and before a camelCase capital, and no character', () => {
    const node = code(plain('mcp_fetch_timeout_seconds'));
    const tree = inCell(node);
    rehypeTableLabels()(tree);
    expect(render(node)).toBe('mcp_|fetch_|timeout_|seconds');
    expect(copy(node)).toBe('mcp_fetch_timeout_seconds');

    const mixed = code(plain('api/v1/getDocumentByIdentifier.json'));
    rehypeTableLabels()(inCell(mixed));
    expect(render(mixed)).toBe('api/|v1/|get|Document|By|Identifier.|json');
    expect(copy(mixed)).toBe('api/v1/getDocumentByIdentifier.json');
  });

  it('leaves short code whole', () => {
    const node = code(plain('invalid-argument'));
    rehypeTableLabels()(inCell(node));
    expect(render(node)).toBe('invalid-argument');
  });

  it('does not break between consecutive separators or after a trailing one', () => {
    const node = code(plain('a_very_long_prefix__with_double_and_trailing_'));
    rehypeTableLabels()(inCell(node));
    expect(render(node)).toBe('a_|very_|long_|prefix__|with_|double_|and_|trailing_');
  });

  it('breaks inside highlighted spans, and leaves code outside a table and in a block alone', () => {
    const span: HastNode = { type: 'element', tagName: 'span', properties: {}, children: [plain('some_long_identifier_name_here_x')] };
    const highlighted = code(span);
    rehypeTableLabels()(inCell(highlighted));
    expect(render(highlighted)).toBe('some_|long_|identifier_|name_|here_|x');

    const prose = code(plain('some_long_identifier_name_here_x'));
    const block = code(plain('some_long_identifier_name_here_x'));
    const tree: HastNode = {
      type: 'element',
      tagName: 'root',
      children: [
        { type: 'element', tagName: 'p', children: [prose] },
        { type: 'element', tagName: 'pre', children: [block] },
      ],
    };
    rehypeTableLabels()(tree);
    expect([render(prose), render(block)]).toEqual(['some_long_identifier_name_here_x', 'some_long_identifier_name_here_x']);
  });

  it('breaks the same text once when tables nest', () => {
    const node = code(plain('some_long_identifier_name_here_x'));
    const outer = inCell({ type: 'element', tagName: 'div', children: [inCell(node)] });
    rehypeTableLabels()(outer);
    expect(render(node)).toBe('some_|long_|identifier_|name_|here_|x');
  });
});
