import { describe, expect, it } from 'vitest';
import { fakeSource } from '../test/fake-source';
import { buildSitemap, robotsTxt, sitemapXml } from './sitemap';

const site = 'https://docs.example.com';
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);

describe('sitemapXml', () => {
  it('lists canonical addresses, sorted, once each', () => {
    const xml = sitemapXml(site, ['/run/deploy', '/quickstart/', '/quickstart']);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')).toBe(true);
    expect(locs(xml)).toEqual(['https://docs.example.com/quickstart', 'https://docs.example.com/run/deploy']);
  });

  it('escapes what XML reserves', () => {
    expect(locs(sitemapXml(site, ["/a&b'c"]))).toEqual(['https://docs.example.com/a&#38;b&#39;c']);
  });
});

describe('buildSitemap', () => {
  const source = fakeSource();
  const urls = locs(buildSitemap(site, source));

  it('lists every page the source holds, written and generated', () => {
    expect(urls).toHaveLength(source.getPages().length);
    expect(urls).toContain('https://docs.example.com/');
    expect(urls).toContain('https://docs.example.com/quickstart');
    expect(urls).toContain('https://docs.example.com/reference/api/items/getItem');
  });

  it('lists only page addresses', () => {
    for (const url of urls.filter((url) => url !== 'https://docs.example.com/')) {
      expect(url).not.toMatch(/\/$|\.md$|\.txt$/);
    }
  });
});

describe('robotsTxt', () => {
  it('allows every crawler and names the sitemap, whether or not the address ends in a slash', () => {
    const expected = 'User-agent: *\nAllow: /\n\nSitemap: https://docs.example.com/sitemap.xml\n';
    expect(robotsTxt('https://docs.example.com')).toBe(expected);
    expect(robotsTxt('https://docs.example.com/')).toBe(expected);
  });
});
