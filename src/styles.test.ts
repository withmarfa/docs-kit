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
});
