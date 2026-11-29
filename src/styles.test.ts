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

  it('keeps code in the first column on one line and lets later cells wrap', () => {
    const rule = (selector: string) =>
      css.match(new RegExp(`^${selector.replace(/[()[\]*]/g, '\\$&')}[^{]*\\{([^}]*)\\}`, 'm'))?.[1] ?? '';
    expect(rule('.prose :is(th, td) code')).toContain('white-space: nowrap');
    const later = rule('.prose :is(th, td):not(:first-child) code');
    expect(later).toContain('white-space: normal');
    expect(later).toContain('overflow-wrap: break-word');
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
