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
