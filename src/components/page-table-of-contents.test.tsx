// @vitest-environment jsdom
import { act, type ComponentProps, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageTableOfContents, PageTableOfContentsPopover } from './page-table-of-contents';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Fumadocs lists every heading in view, in document order. TOCItem renders the
// link and sets `data-active` itself; the kit's own value must win.
let visible: string[] = [];
const items = [
  { url: '#install', title: 'Install', depth: 2 },
  { url: '#configure', title: 'Configure', depth: 2 },
  { url: '#deploy', title: 'Deploy', depth: 2 },
];

vi.mock('fumadocs-core/toc', () => ({
  useActiveAnchors: () => visible,
  TOCItem: ({ href, children, ...props }: ComponentProps<'a'>) => (
    <a href={href} data-active="false" {...props}>
      {children}
    </a>
  ),
}));
vi.mock('fumadocs-ui/components/toc', () => ({
  useTOCItems: () => items,
  TOCScrollArea: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  visible = [];
});

describe('PageTableOfContents', () => {
  it('marks only the first heading in view as current', () => {
    visible = ['configure', 'deploy'];
    act(() => root.render(<PageTableOfContents />));
    const current = [...container.querySelectorAll('a[data-active="true"]')].map((a) => a.textContent);
    expect(current).toEqual(['Configure']);
  });

  it('marks none when no heading is known', () => {
    act(() => root.render(<PageTableOfContents />));
    expect(container.querySelectorAll('a[data-active="true"]')).toHaveLength(0);
  });
});

describe('PageTableOfContentsPopover', () => {
  it('names the first heading in view on the phone bar', () => {
    visible = ['install', 'configure'];
    act(() => root.render(<PageTableOfContentsPopover />));
    expect(container.querySelector('button')?.textContent).toBe('Install');
  });

  it('follows the page as the headings in view change', () => {
    visible = ['install'];
    act(() => root.render(<PageTableOfContentsPopover />));
    visible = ['deploy'];
    act(() => root.render(<PageTableOfContentsPopover />));
    expect(container.querySelector('button')?.textContent).toBe('Deploy');
  });

  it('says "On this page" before any heading is known', () => {
    act(() => root.render(<PageTableOfContentsPopover />));
    expect(container.querySelector('button')?.textContent).toBe('On this page');
  });
});
