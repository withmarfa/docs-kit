// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FrameworkProvider } from 'fumadocs-core/framework';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PageHeader, pageDescriptionClass, pageTitleClass } from './page-header';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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

const render = (node: React.ReactNode) =>
  act(() =>
    root.render(
      <FrameworkProvider usePathname={() => '/page'} useRouter={() => ({ push() {}, refresh() {} })} useParams={() => ({})}>
        {node}
      </FrameworkProvider>,
    ),
  );

describe('the page header', () => {
  it('draws the title and the Copy Markdown button on one row, then the description', () => {
    render(<PageHeader title="Start" description="Begin here." markdownUrl="/start.md" />);
    const row = container.querySelector('h1')!.parentElement!;
    expect(row.querySelector('button')?.textContent).toContain('Copy Markdown');
    expect(row.nextElementSibling?.textContent).toBe('Begin here.');
  });

  it('gives the title and the description the exported classes', () => {
    render(<PageHeader title="Start" description="Begin here." descriptionClassName="mb-0" />);
    for (const name of pageTitleClass.split(' ')) expect(container.querySelector('h1')!.classList.contains(name)).toBe(true);
    const description = container.querySelector('h1')!.parentElement!.nextElementSibling!;
    expect(pageDescriptionClass).toContain('mb-6');
    expect(description.className).toContain('mb-0');
    expect(description.className).not.toContain('mb-6');
  });

  it('draws the icon before the title text, and what follows after the description', () => {
    render(
      <PageHeader title="Start" icon={<i data-testid="icon" />} description="Begin here.">
        <p>Identifier</p>
      </PageHeader>,
    );
    expect(container.querySelector('h1')!.firstElementChild?.getAttribute('data-testid')).toBe('icon');
    expect(container.lastElementChild?.textContent).toBe('Identifier');
  });

  it('leaves out the button without a Markdown address and the description without text', () => {
    render(<PageHeader title="Start" />);
    expect(container.querySelector('button')).toBeNull();
    expect(container.querySelector('p')).toBeNull();
  });
});
