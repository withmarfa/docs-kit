import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

/* A `.prose` rule that reaches into the body must leave a `not-prose` box alone,
   as the typography plugin's own rules do: a site draws a table, a list or a
   heading of its own there. Selectors are matched on the line that opens the rule.
   The container itself and its first and last child are left out: those rules only
   take the outer margin off the body's edges, whatever sits there. */
describe('styles.css', () => {
  const selectors = [...css.matchAll(/^[ \t]*(\.prose [^{;}\n]*)\{/gm)]
    .map((m) => m[1]!.trim())
    .filter((selector) => !['.prose', '.prose > :first-child', '.prose > :last-child'].includes(selector));

  it('finds the prose rules', () => {
    expect(selectors.length).toBeGreaterThan(10);
  });

  it('keeps every rule that reaches into the prose out of a not-prose box', () => {
    const unguarded = selectors.filter((selector) => !selector.includes('not-prose'));
    expect(unguarded).toEqual([]);
  });

  it('guards the table rules, desktop and phone', () => {
    const tables = selectors.filter((selector) => /\b(table|th|td|thead|tbody)\b/.test(selector));
    expect(tables.length).toBeGreaterThanOrEqual(7);
    expect(tables.every((selector) => selector.includes('not-prose'))).toBe(true);
  });

  /* The declarations of every rule that opens with exactly this selector. */
  const rule = (selector: string) =>
    [...css.matchAll(/^([^\n{}]*?)\s*\{([^{}]*)\}/gm)]
      .filter((m) => m[1]!.trim() === selector)
      .map((m) => m[2])
      .join('\n');

  const guard = ":not(:where([class~='not-prose'], [class~='not-prose'] *))";

  it('draws a heading that is only a name in code without the chip', () => {
    expect(css).toMatch(/\.prose :is\(h2, h3, h4\):not\([^{]*> code:only-child,\s*\.prose :is\(h2, h3, h4\):not\([^{]*> a > code:only-child \{[^}]*background: none/);
  });

  it('keeps a search row that is only code as one whole chip, with an ellipsis inside it', () => {
    const chip = rule('.docs-kit-search-item > div.min-w-0 > p > code:only-child');
    expect(chip).toContain('display: inline-block');
    expect(chip).toContain('max-width: 100%');
    expect(chip).toContain('text-overflow: ellipsis');
  });

  it('lays a table of up to five columns out by how many there are, so tables on a page share their lines', () => {
    expect(rule(`.prose table${guard}:not(:has(> thead th:nth-child(6)))`)).toContain(
      'table-layout: fixed',
    );
    expect(rule(`.prose thead th:first-child:nth-last-child(2)${guard}`)).toContain('width: 45%');
    expect(rule(`.prose thead th:first-child:nth-last-child(3)${guard}`)).toContain('width: 30%');
  });

  it('breaks a word a cell cannot fit, and lets code in any column wrap', () => {
    expect(css).toMatch(/\.prose :is\(th, td\)[^{]*\{[^}]*overflow-wrap: break-word/);
    expect(css).not.toMatch(/\.prose :is\(th, td\)[^{]*code[^{]*\{[^}]*nowrap/);
  });

  it('stacks a table into entries by the width of its column, not of the screen', () => {
    expect(css).toMatch(/\.docs-kit-table \{\s*container: docs-kit-table \/ inline-size;/);
    const query = css.match(/@container docs-kit-table \(width < 35rem\) \{([\s\S]*?)\n\}\n/)?.[1] ?? '';
    expect(query).toContain('display: block');
    expect(query).toContain('attr(data-label)');
    expect(css).not.toMatch(/@media \(max-width: 639px\) \{\s*\.prose table/);
  });

  it('keeps short inline code on one line, and long code wrapping', () => {
    expect(rule(`.prose :where(code[data-short])${guard}`)).toContain('white-space: nowrap');
    expect(rule(`.prose :where(code)${guard}`)).toContain('overflow-wrap: anywhere');
    expect(css).toContain('& td code:not([data-short])');
  });

  it('shows a previous or next card whole, with room under the last one', () => {
    const description = rule('.docs-kit-page-footer > a > p:last-child');
    expect(description).toContain('white-space: normal');
    expect(description).not.toContain('line-clamp: 2');
    expect(rule('#nd-page')).toContain('padding-bottom');
  });

  it('puts the docs drawer under the top bar and leaves out its own close button', () => {
    expect(rule('#nd-sidebar-mobile')).toContain('top: calc(');
    expect(rule("#nd-sidebar-mobile [aria-controls='nd-sidebar-mobile']")).toContain('display: none');
  });

  it('wraps code below 1024px with a hanging indent that adds to the block padding', () => {
    const wrap = css.match(/@media \(max-width: 63\.9375rem\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
    // Fumadocs sets a line's padding under a three-class selector, so the rule
    // repeats `.shiki` to out-rank it; a single class leaves the first line on the border.
    expect(wrap).toContain('figure.shiki.shiki pre .line');
    expect(wrap).toContain('padding-inline-start: calc(var(--padding-left) + 2ch)');
    expect(wrap).toContain('text-indent: -2ch');
  });

  it('gives the copy button of a block with no title its own fill and a fade', () => {
    expect(css).toMatch(/figure\.shiki:not\(:has\(figcaption\)\) > div\.absolute::before/);
    expect(css).toMatch(/figure\.shiki:not\(:has\(figcaption\)\) > div\.absolute::after/);
  });
});
