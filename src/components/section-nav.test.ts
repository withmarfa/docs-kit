import { describe, expect, it } from 'vitest';
import { createSections, sectionFor } from './section-nav';

const sections = createSections([
  { label: 'Home', href: '/' },
  { label: 'Guides', href: '/guides/start', prefix: '/guides' },
  { label: 'Reference', href: '/reference/cli', prefix: '/reference' },
]);

describe('createSections and sectionFor', () => {
  it('puts each page in the section whose prefix holds it', () => {
    expect(sectionFor(sections, '/guides/start')).toBe('Guides');
    expect(sectionFor(sections, '/guides')).toBe('Guides');
    expect(sectionFor(sections, '/reference/api/items/getItem')).toBe('Reference');
  });

  it('puts every page no prefix claims in the section with no prefix', () => {
    expect(sectionFor(sections, '/')).toBe('Home');
    expect(sectionFor(sections, '/quickstart')).toBe('Home');
    expect(sectionFor(sections, '/glossary')).toBe('Home');
  });

  it('matches a whole path segment, not the start of a name', () => {
    expect(sectionFor(sections, '/guidesome')).toBe('Home');
    expect(sectionFor(sections, '/references')).toBe('Home');
  });

  it('names no section when none claims the page', () => {
    const onlyPrefixed = createSections([
      { label: 'A', href: '/a/x', prefix: '/a' },
      { label: 'B', href: '/b/x', prefix: '/b' },
    ]);
    expect(sectionFor(onlyPrefixed, '/elsewhere')).toBeUndefined();
    expect(sectionFor(onlyPrefixed, '/')).toBeUndefined();
  });

  it('has no section for a site with none', () => {
    expect(sectionFor([], '/anything')).toBeUndefined();
  });
});
