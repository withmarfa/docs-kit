// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('fumadocs-ui/contexts/search', () => ({ useSearchContext: () => ({ enabled: false, setOpenSearch() {} }) }));

const { HeaderBar } = await import('./site-header');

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
});

const render = (node: ReactNode) => act(() => root.render(node));
const home = () => container.querySelector<HTMLAnchorElement>('a[href="/"]')!;

describe('the name in the top bar', () => {
  it('is the bare title in its link when the site gives no logo or byline', () => {
    render(<HeaderBar title="Example" href="/" actions={null} />);
    expect(home().innerHTML).toBe('Example');
  });

  it('draws the logo before the title and the byline after it, all inside the one home link', () => {
    render(<HeaderBar title="Example" href="/" logo={<img src="/mark.png" alt="" />} byline="by Acme" actions={null} />);
    const parts = [...home().children].map((child) => child.tagName + ':' + (child.textContent ?? ''));
    expect(parts).toEqual(['IMG:', 'SPAN:Example', 'SPAN:by Acme']);
    expect(container.querySelectorAll('a')).toHaveLength(1);
  });

  it('mutes the byline, sets it a step smaller and hides it only on the narrowest phones', () => {
    render(<HeaderBar title="Example" href="/" byline="by Acme" actions={null} />);
    const byline = [...home().children].find((child) => child.textContent === 'by Acme')!;
    expect(byline.className).toContain('text-fd-muted-foreground');
    expect(byline.className).toContain('text-[0.8125rem]');
    expect(byline.className).toContain('max-[340px]:hidden');
    expect(byline.className).not.toContain('max-sm:hidden');
  });

  it('takes a logo without a byline', () => {
    render(<HeaderBar title="Example" href="/" logo={<svg />} actions={null} />);
    expect([...home().children].map((child) => child.tagName)).toEqual(['svg', 'SPAN']);
  });
});
