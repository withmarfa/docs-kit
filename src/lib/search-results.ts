/** One row of the search box's list, as Fumadocs's search API answers it. */
export type SearchRow = {
  id: string;
  type: 'page' | 'heading' | 'text';
  content: string;
  url: string;
  breadcrumbs?: string[];
};

export const ROWS_PER_PAGE_IN_BOX = 3;

const LINE_LENGTH = 110;

const LEAD = 24;

function closeMark(text: string): string {
  const opened = text.split('<mark>').length - 1;
  const closed = text.split('</mark>').length - 1;
  if (opened <= closed) return text;
  const at = text.lastIndexOf('<mark>');
  return `${text.slice(0, at)}${text.slice(at + '<mark>'.length)}`;
}

// Fumadocs wraps each match in `<mark>`, and a cut keeps that markup whole.

export function oneLine(content: string): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  if (flat.length <= LINE_LENGTH) return flat;

  const match = flat.indexOf('<mark>');
  let start = 0;
  if (match > LEAD) {
    const space = flat.indexOf(' ', match - LEAD);
    start = space !== -1 && space < match ? space + 1 : match;
  }
  const rest = flat.slice(start);
  let end = rest.length;
  if (rest.length > LINE_LENGTH) {
    const space = rest.lastIndexOf(' ', LINE_LENGTH);
    end = space > 0 ? space : LINE_LENGTH;
  }
  const cut = closeMark(rest.slice(0, end));
  return `${start > 0 ? '… ' : ''}${cut}${end < rest.length ? ' …' : ''}`;
}

// Fumadocs returns up to eight full-paragraph rows per page, so a page that repeats the query's word pushed every other page off the list.

export function shapeRows(rows: SearchRow[]): SearchRow[] {
  const shaped: SearchRow[] = [];
  let seen = new Set<string>();
  for (const row of rows) {
    if (row.type === 'page') {
      seen = new Set();
      shaped.push(row);
      continue;
    }
    // A table repeats the same cell text on every row.
    const content = oneLine(row.content);
    if (seen.size >= ROWS_PER_PAGE_IN_BOX || seen.has(content)) continue;
    seen.add(content);
    shaped.push({ ...row, content });
  }
  return shaped;
}
