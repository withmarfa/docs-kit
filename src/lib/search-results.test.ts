import { describe, expect, it } from 'vitest';
import { ROWS_PER_PAGE_IN_BOX, oneLine, shapeRows, type SearchRow } from './search-results';

const row = (id: string, type: SearchRow['type'], content: string, url = '/a'): SearchRow => ({ id, type, content, url });

describe('oneLine', () => {
  it('leaves a short row as it is, on one line', () => {
    expect(oneLine('A <mark>short</mark>\nrow.')).toBe('A <mark>short</mark> row.');
  });

  it('cuts a long row at a word and ends it with an ellipsis', () => {
    const line = oneLine(`${'word '.repeat(60)}`);
    expect(line.length).toBeLessThan(120);
    expect(line.endsWith(' …')).toBe(true);
    expect(line).not.toContain('\n');
  });

  it('starts near the first match, so a match late in a paragraph still shows', () => {
    const text = `${'before '.repeat(40)}the <mark>snapshot</mark> is taken ${'after '.repeat(40)}`;
    const line = oneLine(text);
    expect(line.startsWith('… ')).toBe(true);
    expect(line).toContain('<mark>snapshot</mark>');
    expect(line.endsWith(' …')).toBe(true);
  });

  it('never leaves a mark open', () => {
    const text = `${'x '.repeat(52)}<mark>one two three four five six</mark> tail`;
    const line = oneLine(text);
    expect((line.match(/<mark>/g) ?? []).length).toBe((line.match(/<\/mark>/g) ?? []).length);
  });

  it('cuts a word longer than the line where it stands', () => {
    expect(oneLine('x'.repeat(300)).length).toBeLessThanOrEqual(112);
  });
});

describe('shapeRows', () => {
  it('keeps each page, with at most three rows under it', () => {
    const rows = [
      row('p1', 'page', 'First', '/a'),
      ...Array.from({ length: 6 }, (_, i) => row(`t${i}`, 'text', `Paragraph ${i}`, '/a')),
      row('p2', 'page', 'Second', '/b'),
      row('t9', 'text', 'Another', '/b'),
    ];
    const shaped = shapeRows(rows);
    expect(shaped.map((r) => r.id)).toEqual(['p1', 't0', 't1', 't2', 'p2', 't9']);
    expect(ROWS_PER_PAGE_IN_BOX).toBe(3);
  });

  it('shows a repeated row once, as a table repeats its cells', () => {
    const shaped = shapeRows([row('p', 'page', 'Page'), row('a', 'text', 'Same cell'), row('b', 'text', 'Same cell'), row('c', 'heading', 'Other')]);
    expect(shaped.map((r) => r.id)).toEqual(['p', 'a', 'c']);
  });

  it('puts a long row on one line and leaves the page title as it is', () => {
    const title = 'A page title '.repeat(20);
    const [page, text] = shapeRows([row('p', 'page', title), row('t', 'text', 'line one\n\nline two')]);
    expect(page.content).toBe(title);
    expect(text.content).toBe('line one line two');
  });

  it('answers an empty list with an empty list', () => {
    expect(shapeRows([])).toEqual([]);
  });
});
