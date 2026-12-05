import type { StructuredData, StructuredDataContent } from 'fumadocs-core/mdx-plugins/remark-structure';

export type { StructuredData };

const TAG_START = /^<(\/?)[A-Z][\w.]*/;
const TEXT_ATTRIBUTES = new Set(['title', 'description']);

// Reads one tag at `start`: its end, and the text of its title and description. Null when the tag never closes.
function readTag(source: string, start: number): { end: number; texts: string[] } | null {
  const head = TAG_START.exec(source.slice(start));
  if (!head) return null;
  const texts: string[] = [];
  let i = start + head[0].length;
  const skipSpace = () => {
    while (i < source.length && /\s/.test(source[i])) i++;
  };
  const quoted = (): string | null => {
    const quote = source[i];
    const end = source.indexOf(quote, i + 1);
    if (end < 0) return null;
    const value = source.slice(i + 1, end);
    i = end + 1;
    return value;
  };
  for (;;) {
    skipSpace();
    if (source.startsWith('/>', i)) return { end: i + 2, texts };
    if (source[i] === '>') return { end: i + 1, texts };
    if (head[1] === '/' || i >= source.length) return null;
    if (source[i] === '{') {
      if (!skipBraces()) return null;
      continue;
    }
    const name = /^[\w:.-]+/.exec(source.slice(i))?.[0];
    if (!name) return null;
    i += name.length;
    skipSpace();
    if (source[i] !== '=') continue;
    i++;
    skipSpace();
    if (source[i] === '"' || source[i] === "'") {
      const value = quoted();
      if (value === null) return null;
      if (TEXT_ATTRIBUTES.has(name) && value.trim()) texts.push(value.trim());
    } else if (source[i] === '{') {
      const from = i;
      if (!skipBraces()) return null;
      const literal = /^\{\s*(["'])(.*)\1\s*\}$/s.exec(source.slice(from, i));
      if (TEXT_ATTRIBUTES.has(name) && literal?.[2].trim()) texts.push(literal[2].trim());
    } else return null;
  }

  function skipBraces(): boolean {
    let depth = 0;
    for (; i < source.length; i++) {
      const char = source[i];
      if (char === '"' || char === "'" || char === '`') {
        const end = source.indexOf(char, i + 1);
        if (end < 0) return false;
        i = end;
      } else if (char === '{') depth++;
      else if (char === '}' && --depth === 0) {
        i++;
        return true;
      }
    }
    return false;
  }
}

// A component record is its title and description, then its children's text. A tag that cannot be read leaves the record as written.
function withoutComponent(content: string): string {
  const text = content.trim();
  if (!TAG_START.test(text)) return text;
  const pieces: string[] = [];
  let i = 0;
  while (i < text.length) {
    const next = text.indexOf('<', i);
    const tick = text.indexOf('`', i);
    if (tick >= 0 && (next < 0 || tick < next)) {
      const stop = text.indexOf('`', tick + 1) + 1 || text.length;
      pieces.push(text.slice(i, stop));
      i = stop;
      continue;
    }
    if (next < 0 || !TAG_START.test(text.slice(next))) {
      const stop = next < 0 ? text.length : next + 1;
      pieces.push(text.slice(i, stop));
      i = stop;
      continue;
    }
    pieces.push(text.slice(i, next));
    const tag = readTag(text, next);
    if (!tag) return text;
    pieces.push(' ', ...tag.texts.flatMap((value) => [value, ' ']));
    i = tag.end;
  }
  return pieces.join('').replace(/[ \t]+/g, ' ').trim();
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
    const cells = [...(seenHeaders.has(record.table) ? [] : cellsOf(header)), ...rows.flatMap(cellsOf)];
    seenHeaders.add(record.table);
    return cells.map((content) => ({ heading: record.heading, content, table: record.table }));
  });
  return { headings: data.headings, contents };
}
