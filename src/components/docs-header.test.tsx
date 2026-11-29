// @vitest-environment jsdom
import { act, useState, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The sidebar's state, trigger and drawer as Fumadocs draws them: the trigger
// is a button named for the state, and the open drawer holds a close button of
// its own that controls the same drawer.
let setOpen: (open: boolean) => void = () => {};
let isOpen = false;
vi.mock('fumadocs-ui/layouts/notebook', () => ({
  useNotebookLayout: () => ({
    slots: {
      sidebar: {
        useSidebar: () => ({ open: isOpen, setOpen: (open: boolean) => setOpen(open) }),
        trigger: (props: ComponentProps<'button'>) => (
          <button
            type="button"
            aria-label={isOpen ? 'Close Sidebar' : 'Open Sidebar'}
            aria-expanded={isOpen}
            aria-controls="nd-sidebar-mobile"
            onClick={() => setOpen(!isOpen)}
            {...props}
          />
        ),
      },
    },
  }),
}));
vi.mock('fumadocs-ui/contexts/search', () => ({ useSearchContext: () => ({ enabled: false, setOpenSearch() {} }) }));
vi.mock('fumadocs-ui/provider/base', () => ({ useTheme: () => ({ theme: 'light', setTheme() {} }) }));
vi.mock('@tanstack/react-router', () => ({ useRouterState: () => '/' }));

const { DocsHeader } = await import('./docs-header');

function Page() {
  const [open, set] = useState(false);
  isOpen = open;
  setOpen = set;
  return (
    <>
      <DocsHeader site={{ title: 'Docs' }} />
      {open ? (
        <aside id="nd-sidebar-mobile">
          <button type="button" aria-label="Close Sidebar" aria-controls="nd-sidebar-mobile" onClick={() => set(false)} />
          <a href="/next">Next</a>
        </aside>
      ) : null}
    </>
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<Page />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const toggle = () => container.querySelector<HTMLButtonElement>('header [aria-controls="nd-sidebar-mobile"]')!;
const drawerClose = () => container.querySelector<HTMLButtonElement>('#nd-sidebar-mobile button')!;

describe('the menu button on a phone', () => {
  it('is the only control for the sidebar while the drawer is shut', () => {
    expect(toggle().getAttribute('aria-label')).toBe('Open Sidebar');
    expect(toggle().hasAttribute('inert')).toBe(false);
  });

  it('leaves the accessibility tree and the tab order while the drawer is open, so one Close Sidebar remains', () => {
    act(() => toggle().click());
    expect(toggle().hasAttribute('inert')).toBe(true);
    const live = [...container.querySelectorAll<HTMLElement>('[aria-controls="nd-sidebar-mobile"]')].filter(
      (element) => !element.closest('[inert]'),
    );
    expect(live).toEqual([drawerClose()]);
  });

  it('hands focus to the drawer when it opens', async () => {
    toggle().focus();
    act(() => toggle().click());
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    expect(document.activeElement).toBe(drawerClose());
  });

  it('takes focus back when the drawer closes with focus inside it', () => {
    act(() => toggle().click());
    act(() => drawerClose().click());
    expect(toggle().hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(toggle());
  });

  it('closes the drawer on Escape and takes focus back to the button', () => {
    act(() => toggle().click());
    drawerClose().focus();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('#nd-sidebar-mobile')).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('ignores Escape while the drawer is shut', () => {
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('leaves focus where it is when the drawer closes with focus somewhere else', () => {
    act(() => toggle().click());
    const outside = document.createElement('input');
    document.body.append(outside);
    outside.focus();
    act(() => drawerClose().click());
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });
});
