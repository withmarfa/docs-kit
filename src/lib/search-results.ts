/** One row of the search box's list, as Fumadocs's search API answers it. */
export type SearchRow = {
  id: string;
  type: 'page' | 'heading' | 'text';
  content: string;
  url: string;
  breadcrumbs?: string[];
};

/** The rows of text and headings the box shows under one page's title. */
export const ROWS_PER_PAGE_IN_BOX = 3;

/** The longest a row of text runs, in characters, before it is cut. The box shows each row on one line. */
const LINE_LENGTH = 110;

/** How much of a row's text may come before its first match, so the match is not cut off the end of the line. */
const LEAD = 24;

/** Remove the last `<mark>` when the text has more of them than `</mark>`, so a cut never leaves one open. */
function closeMark(text: string): string {
  const opened = text.split('<mark>').length - 1;
  const closed = text.split('</mark>').length - 1;
  if (opened <= closed) return text;
  const at = text.lastIndexOf('<mark>');
  return `${text.slice(0, at)}${text.slice(at + '<mark>'.length)}`;
}

/**
 * A row's text as one line of about `LINE_LENGTH` characters around its first
 * match, cut at a word and ending in an ellipsis where it was cut. Fumadocs
 * wraps each match in `<mark>`, and a cut keeps that markup whole.
 */
export function oneLine(content: string): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  if (flat.length <= LINE_LENGTH) return flat;

  const match = flat.indexOf('<mark>');
  let start = 0;
  if (match > LEAD) {
    // Start at the first word boundary after the lead-in's start; a match is never before it.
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

/**
 * The list the search box shows: under each page's title, at most
 * `ROWS_PER_PAGE_IN_BOX` rows, each on one line, and a row once. Fumadocs
 * returns up to eight rows of full paragraphs for a page, so a page that
 * repeats the query's word pushed every other page off the list.
 */
export function shapeRows(rows: SearchRow[]): SearchRow[] {
  const shaped: SearchRow[] = [];
  let seen = new Set<string>();
  for (const row of rows) {
    if (row.type === 'page') {
      seen = new Set();
      shaped.push(row);
      continue;
    }
    // A table repeats the same cell text on every row, and each row is a hit.
    const content = oneLine(row.content);
    if (seen.size >= ROWS_PER_PAGE_IN_BOX || seen.has(content)) continue;
    seen.add(content);
    shaped.push({ ...row, content });
  }
  return shaped;
}
