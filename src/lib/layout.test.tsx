import { describe, expect, it } from 'vitest';
import { baseOptions } from './layout';

describe('baseOptions', () => {
  it('names the site and links to the root by default', () => {
    const options = baseOptions({ title: 'Example Docs' });
    expect(options.nav).toEqual({ title: 'Example Docs', url: '/' });
    expect(options.links).toEqual([]);
    expect(options).not.toHaveProperty('githubUrl');
  });

  it('turns each icon link into an external icon link of the phone menu', () => {
    const options = baseOptions({
      title: 'Example Docs',
      url: '/home',
      githubUrl: 'https://github.com/example/repo',
      links: [{ label: 'npm', href: 'https://www.npmjs.com/package/example', icon: null }],
    });
    expect(options.nav?.url).toBe('/home');
    expect(options).not.toHaveProperty('githubUrl');
    expect(options.links).toMatchObject([
      { type: 'icon', label: 'GitHub', url: 'https://github.com/example/repo', external: true },
      { type: 'icon', label: 'npm', text: 'npm', url: 'https://www.npmjs.com/package/example', icon: null, external: true },
    ]);
  });
});
