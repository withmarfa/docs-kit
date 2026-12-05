import type { StructuredData, StructuredDataContent } from 'fumadocs-core/mdx-plugins/remark-structure';

export type { StructuredData };

const SEPARATOR = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/;

const ATTRIBUTES = String.raw`(?:[^>"'{}]|"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})*`;
const SELF_CLOSING = new RegExp(String.raw`^<[A-Z][\w.]*${ATTRIBUTES}/>$`);
const ELEMENT = new RegExp(String.raw`^<([A-Z][\w.]*)${ATTRIBUTES}>([\s\S]*)</\1>$`);

function withoutComponent(content: string): string {
  let text = content.trim();
  for (;;) {
    if (SELF_CLOSING.test(text)) return '';
    const inner = ELEMENT.exec(text)?.[2];
    if (inner === undefined) return text;
    text = inner.trim();
  }
}

function cellsOf(row: string): string[] {
  return row
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => withoutComponent(cell.replace(/\\\|/g, '|')))
    .filter(Boolean);
}

// fumadocs-core 16.19 writes each table row as a small Markdown table under its own header row, and keeps a component as its tag.
export function searchRecords(data: StructuredData): StructuredData {
  const seenHeaders = new Set<string>();
  const contents = data.contents.flatMap((record): StructuredDataContent[] => {
    if (record.table === undefined) {
      const content = withoutComponent(record.content);
      return content ? [{ ...record, content }] : [];
    }
    // A record that is already one cell has no row under a header.
    if (!record.content.includes('\n')) return [{ ...record, content: withoutComponent(record.content) }].filter((cell) => cell.content);
    const [header, , ...rows] = record.content.split('\n');
    const cells = [...(seenHeaders.has(record.table) ? [] : cellsOf(header)), ...rows.filter((row) => !SEPARATOR.test(row)).flatMap(cellsOf)];
    seenHeaders.add(record.table);
    return cells.map((content) => ({ heading: record.heading, content, table: record.table }));
  });
  return { headings: data.headings, contents };
}
