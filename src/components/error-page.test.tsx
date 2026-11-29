import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ErrorPage } from './error-page';

describe('ErrorPage', () => {
  const html = renderToStaticMarkup(
    <ErrorPage message="Nothing is here." primaryHref="/" primaryLabel="Go home" secondaryHref="/search" secondaryLabel="Search" />,
  );
  const links = [...html.matchAll(/<a href="([^"]*)" class="([^"]*)">([^<]*)<\/a>/g)];

  it('puts the primary action first', () => {
    expect(links.map((m) => [m[1], m[3]])).toEqual([
      ['/', 'Go home'],
      ['/search', 'Search'],
    ]);
  });

  it('makes both buttons the size and weight of a site\'s main buttons', () => {
    for (const link of links) {
      expect(link[2]).toContain('h-10');
      expect(link[2]).toContain('font-medium');
      expect(link[2]).toContain('text-sm');
    }
  });

  it('draws no second button without a label for it', () => {
    expect(renderToStaticMarkup(<ErrorPage message="x" primaryHref="/" primaryLabel="Go home" />).match(/<a /g)).toHaveLength(1);
  });
});
