// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSections } from './section-nav';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let pathname = '/';
vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) =>
    select({ location: { pathname } }),
}));
vi.mock('fumadocs-ui/contexts/search', () => ({ useSearchContext: () => ({ enabled: true, setOpenSearch() {} }) }));
vi.mock('fumadocs-ui/provider/base', () => ({ useTheme: () => ({ theme: 'light', setTheme() {} }) }));

const { DocsHomeHeader } = await import('./docs-header');
type Site = Parameters<typeof DocsHomeHeader>[0]['site'];

const sections = createSections([
  { label: 'Docs', href: '/docs/start', prefix: '/docs' },
  { label: 'Playground', href: '/playground', prefix: '/playground' },
  { label: 'Reference', href: '/reference/api', prefix: '/reference' },
]);
const links = [{ label: 'GitHub', href: 'https://github.com/example/repo', icon: <svg /> }];

let container: HTMLDivElement;
let root: Root;

const render = (site: Site = { title: 'Example', sections, links }) => act(() => root.render(<DocsHomeHeader site={site} />));

beforeEach(() => {
  pathname = '/';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const button = () => container.querySelector<HTMLButtonElement>('button[aria-controls]')!;
const panel = () => container.querySelector<HTMLElement>(`[id="${button().getAttribute('aria-controls')}"]`);
const press = (key: string) => act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));

describe('the menu on a page outside the docs layout', () => {
  it('is one button, shut at first, that hides from 1024px up where the pills show', () => {
    render();
    expect(container.querySelectorAll('button[aria-controls]')).toHaveLength(1);
    expect(button().getAttribute('aria-label')).toBe('Open menu');
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(button().className).toContain('lg:hidden');
    expect(panel()).toBeNull();
  });

  it('opens a panel that lists every section, then the links and the appearance control', () => {
    render();
    act(() => button().click());
    expect(button().getAttribute('aria-label')).toBe('Close menu');
    expect(button().getAttribute('aria-expanded')).toBe('true');
    const nav = panel()!.querySelector('nav[aria-label="Sections"]')!;
    expect([...nav.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Docs', '/docs/start'],
      ['Playground', '/playground'],
      ['Reference', '/reference/api'],
    ]);
    const order = [...panel()!.querySelectorAll('nav, a[aria-label="GitHub"], [data-theme-toggle]')].map((el) => el.localName);
    expect(order).toEqual(['nav', 'a', 'button']);
  });

  it('fills the screen under the bar, with the links and appearance control pinned at its foot, as in the docs drawer', () => {
    render();
    act(() => button().click());
    expect(panel()!.className).toContain('inset-x-0');
    expect(panel()!.className).toContain('h-[calc(100dvh-3.5rem-1px)]');
    const row = panel()!.querySelector('[data-theme-toggle]')!.parentElement!;
    expect(row.className).toContain('mt-auto');
    expect(row.querySelector('a[aria-label="GitHub"]')).not.toBeNull();
  });

  it('marks the current section with weight and colour, and no fill, so it differs from the current page\'s pill', () => {
    pathname = '/playground';
    render();
    act(() => button().click());
    const current = panel()!.querySelector('nav a[aria-current="true"]')!;
    expect(current.getAttribute('data-current')).toBe('true');
    expect(current.hasAttribute('data-active')).toBe(false);
    expect(current.className).not.toContain('data-[current=true]:bg-');
  });

  it('marks the section that holds the current page', () => {
    pathname = '/playground';
    render();
    act(() => button().click());
    const current = [...panel()!.querySelectorAll('nav a')].filter((a) => a.getAttribute('aria-current') === 'true');
    expect(current.map((a) => a.textContent)).toEqual(['Playground']);
  });

  it('moves focus into the panel when it opens, to the current section', () => {
    pathname = '/reference/api';
    render();
    button().focus();
    act(() => button().click());
    expect(document.activeElement?.textContent).toBe('Reference');
    expect(panel()!.contains(document.activeElement)).toBe(true);
  });

  it('closes on Escape and returns focus to the button', () => {
    render();
    act(() => button().click());
    press('Escape');
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('closes on the X and returns focus to the button', () => {
    render();
    act(() => button().click());
    act(() => button().click());
    expect(panel()).toBeNull();
    expect(button().getAttribute('aria-label')).toBe('Open menu');
    expect(document.activeElement).toBe(button());
  });

  it('closes when a section is chosen, even the one already open', () => {
    pathname = '/docs/start';
    render();
    act(() => button().click());
    // jsdom does not navigate, and says so on stderr.
    const stay = (event: Event) => event.preventDefault();
    document.addEventListener('click', stay);
    act(() => panel()!.querySelector<HTMLAnchorElement>('nav a[aria-current]')!.click());
    document.removeEventListener('click', stay);
    expect(panel()).toBeNull();
  });

  it('closes when the page changes', () => {
    render();
    act(() => button().click());
    pathname = '/playground';
    render();
    expect(panel()).toBeNull();
  });

  it('leaves focus where it is when it closes with focus somewhere else', () => {
    render();
    act(() => button().click());
    const outside = document.createElement('input');
    document.body.append(outside);
    outside.focus();
    press('Escape');
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it('stops listening for Escape once it is shut', () => {
    render();
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    act(() => button().click());
    act(() => button().click());
    const added = add.mock.calls.filter(([type]) => type === 'keydown');
    const removed = remove.mock.calls.filter(([type]) => type === 'keydown');
    expect(added).toHaveLength(1);
    expect(removed).toHaveLength(1);
    add.mockRestore();
    remove.mockRestore();
  });

  it('moves the appearance control out of the bar below 768px, where the menu carries it', () => {
    render();
    expect(container.querySelector('header [data-theme-toggle]')!.className).toContain('max-md:hidden');
  });

  it('for a site with no sections or links, goes no wider than 768px and holds only the appearance control', () => {
    render({ title: 'Example' });
    expect(button().className).toContain('md:hidden');
    expect(button().className).not.toContain('lg:hidden');
    act(() => button().click());
    expect(panel()!.querySelector('nav')).toBeNull();
    expect(panel()!.querySelector('[data-theme-toggle]')).not.toBeNull();
  });
});
