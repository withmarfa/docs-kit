// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDocsKitMDXComponents } from './mdx-components';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { pre: Pre, Terminal } = getDocsKitMDXComponents() as Record<string, React.ComponentType<any>>;

const block = (text: string) => (
  <Pre className="shiki">
    <code>
      <span className="line">{text}</span>
    </code>
  </Pre>
);

let container: HTMLDivElement;
let root: Root;
let written: string[];

beforeEach(() => {
  written = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (text: string) => (written.push(text), Promise.resolve()) },
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const copy = () => container.querySelector<HTMLButtonElement>('button')!;

describe('the copy button of a code block', () => {
  it('shows two squares, the icon the page\'s Copy Markdown button uses, never a clipboard', () => {
    act(() => root.render(<Pre title="Example">{block('example whoami').props.children}</Pre>));
    expect(copy().querySelector('svg')?.getAttribute('class')).toContain('lucide-copy');
    expect(copy().textContent).toBe('Copy text');
  });

  it('copies the block\'s text and shows a check afterwards', async () => {
    act(() => root.render(block('example whoami')));
    await act(async () => copy().click());
    expect(written).toEqual(['example whoami']);
    expect(copy().querySelector('svg')?.getAttribute('class')).toContain('lucide-check');
    expect(copy().textContent).toBe('Copied text');
  });

  it('copies a terminal\'s command and leaves its output out', async () => {
    act(() =>
      root.render(
        <Terminal>
          {block('example whoami')}
          {block('owner')}
        </Terminal>,
      ),
    );
    await act(async () => copy().click());
    expect(written).toEqual(['example whoami']);
  });
});
