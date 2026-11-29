import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCommit, buildDefines, posthogKey, prerenderFilter } from './build';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('buildCommit', () => {
  it('reads the variable the site names', () => {
    vi.stubEnv('SITE_BUILD_COMMIT', 'abc123');
    expect(buildCommit({ env: 'SITE_BUILD_COMMIT' })).toBe('abc123');
  });

  it('reads BUILD_COMMIT by default', () => {
    vi.stubEnv('BUILD_COMMIT', 'def456');
    expect(buildCommit()).toBe('def456');
  });

  it('falls back to git, and never throws', () => {
    vi.stubEnv('NOT_SET_ANYWHERE', '');
    expect(buildCommit({ env: 'NOT_SET_ANYWHERE' })).toMatch(/^([0-9a-f]{40}(-dirty)?|unknown)$/);
  });
});

describe('posthogKey', () => {
  it('is empty when the variable is not set, which is a working state', () => {
    vi.stubEnv('SITE_POSTHOG_KEY', '');
    expect(posthogKey({ env: 'SITE_POSTHOG_KEY' })).toBe('');
    expect(posthogKey({ env: 'A_VARIABLE_NOBODY_SET' })).toBe('');
  });

  it('reads the variable the site names', () => {
    vi.stubEnv('SITE_POSTHOG_KEY', 'phc_test');
    expect(posthogKey({ env: 'SITE_POSTHOG_KEY' })).toBe('phc_test');
  });
});

describe('buildDefines', () => {
  it('gives the three constants as JSON strings, with the names the site chose for its variables', () => {
    vi.stubEnv('SITE_COMMIT', 'abc123');
    vi.stubEnv('SITE_KEY', 'phc_test');
    const defines = buildDefines({ commitEnv: 'SITE_COMMIT', posthogKeyEnv: 'SITE_KEY' });
    expect(defines.__BUILD_COMMIT__).toBe('"abc123"');
    expect(defines.__POSTHOG_KEY__).toBe('"phc_test"');
    expect(JSON.parse(defines.__BUILD_TIME__)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('defines an empty key as an empty string, so no key is a built value and not an undefined name', () => {
    vi.stubEnv('SITE_KEY', '');
    expect(buildDefines({ posthogKeyEnv: 'SITE_KEY' }).__POSTHOG_KEY__).toBe('""');
  });
});

describe('prerenderFilter', () => {
  const keep = prerenderFilter({ files: ['version.json'], trees: ['/api'], paths: ['/mcp'] });
  const crawled = (path: string) => keep({ path });

  it('keeps pages', () => {
    expect(crawled('/')).toBe(true);
    expect(crawled('/quickstart')).toBe(true);
    expect(crawled('/api-guide')).toBe(true);
  });

  it('leaves out the addresses the Worker answers, however the link was written', () => {
    for (const path of ['/version.json', './version.json', '/a/../version.json', '/api', '/api/', '/api/search?query=x', '../api/search', '/api/docs/topics/?x=1', '/mcp', '/mcp/', '/mcp#frag']) {
      expect(crawled(path), path).toBe(false);
    }
  });

  it('keeps everything when the site names nothing', () => {
    expect(prerenderFilter()({ path: '/api/search' })).toBe(true);
  });
});
