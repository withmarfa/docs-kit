// @vitest-environment jsdom
import { act, type ComponentProps, type ReactNode } from 'react';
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
// Fumadocs's Sidebar draws the banner inside its header, beside the drawer's close button.
vi.mock('fumadocs-ui/layouts/notebook/slots/sidebar', () => ({
  Sidebar: ({ banner }: { banner?: ReactNode }) => (
    <aside>
      <div className="header">
        <button type="button" aria-label="Close sidebar" />
        {banner}
      </div>
    </aside>
  ),
  SidebarProvider: () => null,
  SidebarTrigger: () => null,
  SidebarCollapseTrigger: () => null,
  useSidebar: () => ({ collapsed: false, open: false, setOpen() {} }),
}));

const { createDocsHeaders } = await import('./docs-header');

const sections = createSections([
  { label: 'Docs', href: '/docs/start', prefix: '/docs' },
  { label: 'Playground', href: '/playground', prefix: '/playground' },
]);

let container: HTMLDivElement;
let root: Root;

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

describe('the sidebar slot a site gets from createDocsHeaders', () => {
  it('is left out for a site with no sections', () => {
    expect(createDocsHeaders({ title: 'Example' }).sidebar).toBeUndefined();
    expect(createDocsHeaders({ title: 'Example', sections: [] }).sidebar).toBeUndefined();
  });

  it('keeps the notebook layout slot shape, so the header can read the drawer state from it', () => {
    const { sidebar } = createDocsHeaders({ title: 'Example', sections });
    expect(Object.keys(sidebar!).sort()).toEqual(['collapseTrigger', 'provider', 'root', 'trigger', 'useSidebar']);
  });

  it('lists the sections after the drawer header controls, with the current one marked', () => {
    pathname = '/playground';
    const { sidebar } = createDocsHeaders({ title: 'Example', sections });
    const Root = sidebar!.root;
    act(() => root.render(<Root />));
    const header = container.querySelector('.header')!;
    expect([...header.children].map((child) => child.localName)).toEqual(['button', 'nav']);
    const links = [...header.querySelectorAll('nav[aria-label="Sections"] a')];
    expect(links.map((a) => a.textContent)).toEqual(['Docs', 'Playground']);
    expect(links.filter((a) => a.getAttribute('aria-current') === 'true').map((a) => a.textContent)).toEqual(['Playground']);
  });

  it('hides the list from 1024px up, where the top bar shows the pills', () => {
    const { sidebar } = createDocsHeaders({ title: 'Example', sections });
    const Root = sidebar!.root;
    act(() => root.render(<Root />));
    const nav = container.querySelector('nav')!;
    expect(nav.className).toContain('lg:hidden');
    expect(nav.classList.contains('docs-kit-sections')).toBe(true);
  });

  it('keeps a banner the site passes, after the sections', () => {
    const { sidebar } = createDocsHeaders({ title: 'Example', sections });
    const Root = sidebar!.root;
    act(() => root.render(<Root banner={<p>Version 1</p>} />));
    expect([...container.querySelector('.header')!.children].map((child) => child.localName)).toEqual(['button', 'nav', 'p']);
  });

  it('keeps a banner the site passes as a component', () => {
    const { sidebar } = createDocsHeaders({ title: 'Example', sections });
    const Root = sidebar!.root;
    const Banner = (props: ComponentProps<'div'>) => <p {...props}>Version 2</p>;
    act(() => root.render(<Root banner={Banner} />));
    expect(container.querySelector('.header p')?.textContent).toBe('Version 2');
  });
});
