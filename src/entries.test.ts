import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'tsdown';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// A client entry runs in the browser, where Vite's dev server loads each
// module as written. `fumadocs-core/mdx-plugins` reaches `node:url` through
// remark-image, so one import of it, or of a Node module, in what the browser
// loads stops the page from hydrating. The build is read, not the source, so a
// shared chunk that carries the import counts too.
const CLIENT_ENTRIES = ['index', 'mdx'];

const NODE = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
const forbidden = (specifier: string) =>
  NODE.has(specifier) || specifier.startsWith('fumadocs-core/mdx-plugins') || specifier.startsWith('fumadocs-mdx');

let out: string;

beforeAll(async () => {
  out = mkdtempSync(path.join(tmpdir(), 'docs-kit-entries-'));
  await build({ config: path.resolve('tsdown.config.ts'), outDir: out, dts: false, clean: false, logLevel: 'silent' });
}, 60_000);

afterAll(() => rmSync(out, { recursive: true, force: true }));

/** Every module specifier a built file imports, written `from "x"`, `import "x"` or `import("x")`. */
function importsOf(file: string): string[] {
  const code = readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  return [...code.matchAll(/\bfrom\s+["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)|^import\s+["']([^"']+)["']/gm)].map(
    (match) => (match[1] ?? match[2] ?? match[3])!,
  );
}

/** What an entry loads: its own files, followed through relative imports, and every package they import. */
function graph(entry: string): { files: string[]; packages: string[] } {
  const files: string[] = [];
  const packages = new Set<string>();
  const queue = [path.join(out, `${entry}.js`)];
  while (queue.length) {
    const file = queue.pop()!;
    if (files.includes(file)) continue;
    files.push(file);
    for (const specifier of importsOf(file)) {
      if (specifier.startsWith('.')) queue.push(path.resolve(path.dirname(file), specifier));
      else packages.add(specifier);
    }
  }
  return { files: files.map((file) => path.relative(out, file)), packages: [...packages] };
}

describe('client entries', () => {
  it.each(CLIENT_ENTRIES)('the %s entry loads no Node module and no build-time Fumadocs plugin', (entry) => {
    const { files, packages } = graph(entry);
    expect(files.length).toBeGreaterThan(0);
    expect(packages.filter(forbidden)).toEqual([]);
  });

  it('the config entry is where the build-time plugins are, so the check above can fail', () => {
    expect(graph('config').packages.filter(forbidden)).toContain('fumadocs-core/mdx-plugins');
  });
});
