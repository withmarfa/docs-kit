import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { checkPages, measure, proseText, splitPage, type CheckOptions, type Limits, type Page } from './page-limits';

/** The parts of Vitest the suite uses, passed in so the kit does not depend on it. */
export interface VitestApi {
  describe: (name: string, fn: () => void) => unknown;
  it: (name: string, fn: () => void) => unknown;
  expect: (value: unknown) => {
    toEqual(expected: unknown): void;
    toBe(expected: unknown): void;
    toBeGreaterThan(expected: number): void;
  };
}

export interface PageLimitsSuiteOptions {
  vitest: VitestApi;
  /** The absolute path of the folder that holds the site's `.mdx` pages. */
  contentDir: string;
  /** The site's `page-limits.json`. */
  limits: Limits;
  /** Where the site keeps its pages and generated files, if not the defaults. */
  check?: CheckOptions;
}

function listPages(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((entry) => entry.endsWith('.mdx'))
    .map((entry) => entry.split(path.sep).join('/'))
    .sort();
}

/**
 * The test a site runs over its own pages: every page is within its kind, the
 * limits file holds only keys the check knows, and no MDX markup leaks into the
 * prose the check counts. Call it from a test file:
 *
 * ```ts
 * import * as vitest from 'vitest';
 * import limits from './page-limits.json';
 * definePageLimitsSuite({ vitest, contentDir, limits });
 * ```
 */
export function definePageLimitsSuite({ vitest, contentDir, limits, check }: PageLimitsSuiteOptions): void {
  const { describe, it, expect } = vitest;

  describe('page limits: the pages', () => {
    const pages: Page[] = listPages(contentDir).map((file) => ({
      file,
      text: readFileSync(path.join(contentDir, file), 'utf8'),
    }));

    it('finds the pages', () => {
      expect(pages.length).toBeGreaterThan(0);
      expect(pages.every((page) => measure(splitPage(page.text).body).words > 0)).toBe(true);
    });

    it('keeps every page within its kind', () => {
      expect(checkPages(pages, limits, check)).toEqual([]);
    });

    it('fails a key the check does not know, such as one added back to page-limits.json', () => {
      expect(checkPages(pages, { ...limits, pending: {} } as Limits, check)).toEqual([
        'page-limits.json has "pending", an unknown top-level key. Remove it.',
      ]);
    });

    it('leaves no MDX markup in the prose it counts', () => {
      const leaks = pages.flatMap(({ file, text }) => {
        const prose = proseText(splitPage(text).body).replace(/(`+)(?:(?!\1)[\s\S])*?\1/g, '');
        return [...prose.matchAll(/<\/?[A-Za-z][^\n]{0,40}/g)].map((match) => `${file}: ${match[0]}`);
      });
      expect(leaks).toEqual([]);
    });
  });
}
