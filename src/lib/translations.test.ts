import { describe, expect, it } from 'vitest';
import { translations } from './translations';

const packages = ['fumadocs-ui/dist'];

async function packageKeys(): Promise<string[]> {
  const lists = await Promise.all(
    packages.map(
      async (name) =>
        (
          await import(
            /* @vite-ignore */ new URL(
              `../../node_modules/${name}/.translations/keys.json.js`,
              import.meta.url,
            ).href
          )
        ).default as string[],
    ),
  );
  return lists.flat();
}

// A later capitalized word means title case, unless it is a name.
const NAMES_AND_TEXT = new Set([
  'Copied Markdown(page actions)',
  'Copy Markdown(page actions)',
  'Edit on GitHub(edit page)',
  'OpenID Connect(security scheme)',
  'Open in ChatGPT(page actions)',
  'Open in Claude(page actions)',
  'Open in Cursor(page actions)',
  'Open in GitHub(page actions)',
  'Open in Scira AI(page actions)',
  'Send as Basic Auth header(OAuth dialog)',
  'Send the client ID and secret in the Authorization header.(OAuth dialog)',
  'Use the {name} type in TypeScript.(TypeScript definitions)',
  'View as Markdown(page actions)',
]);

// fumadocs-ui 16.19.7, the lowest supported release, has the first two and not the rest; 16.19.11 has the rest and not the first two.
const IN_ONE_RELEASE = new Set([
  'Next Image(image zoom)(aria-label)',
  'Previous Image(image zoom)(aria-label)',
  'Image Thumbnails(image zoom)(aria-label)',
  'Zoom In(image zoom)(aria-label)',
  'Zoom Out(image zoom)(aria-label)',
]);

function isTitleCase(key: string): boolean {
  const text = key.replace(/(\([^)]*\))+$/, '');
  return text
    .split(' ')
    .slice(1)
    .some((word) => /^[A-Z][a-z]/.test(word));
}

describe('translations', () => {
  it('has a sentence-case label for every title-case label in Fumadocs', async () => {
    const missing = (await packageKeys()).filter(
      (key) => isTitleCase(key) && !NAMES_AND_TEXT.has(key) && !(key in translations),
    );
    expect(missing).toEqual([]);
  });

  it('names only labels that Fumadocs has, or that only some supported release has', async () => {
    const keys = new Set(await packageKeys());
    expect(Object.keys(translations).filter((key) => !keys.has(key) && !IN_ONE_RELEASE.has(key))).toEqual([]);
  });

  it('gives sentence case: only the first word is capitalized', () => {
    const wrong = Object.entries(translations).filter(([, value]) =>
      value
        .split(' ')
        .slice(1)
        .some((word) => /^[A-Z][a-z]/.test(word)),
    );
    expect(wrong).toEqual([]);
  });
});
