import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getDocsKitMDXComponents } from './mdx-components';

// What an MDX page can use without importing it. Rendering each one proves it
// is registered and that it draws on the server, which is where a page's
// first paint and its prerender happen.
describe('MDX components', () => {
  // The map is typed as an MDX map, where any entry may be missing or nested; a page uses these as components.
  const { Tabs, Tab, Steps, Step, TypeTable, Accordions, Accordion, Files, Folder, File, Terminal, table: Table, pre: Pre } =
    getDocsKitMDXComponents() as Record<string, ComponentType<any>>;

  // A fenced block as rehype-code hands it to `pre`: a `code` of `span.line`s.
  const block = (...lines: string[]) => (
    <Pre className="shiki">
      <code>
        {lines.map((line, index) => (
          <span key={index} className="line">
            {line}
          </span>
        ))}
      </code>
    </Pre>
  );

  it('draws tabs, each with its label and its body', () => {
    const html = renderToStaticMarkup(
      <Tabs items={['One', 'Two']}>
        <Tab value="One">First body</Tab>
        <Tab value="Two">Second body</Tab>
      </Tabs>,
    );
    expect(html).toContain('One');
    expect(html).toContain('Two');
    expect(html).toContain('First body');
  });

  it('draws numbered steps', () => {
    const html = renderToStaticMarkup(
      <Steps>
        <Step>First step</Step>
        <Step>Second step</Step>
      </Steps>,
    );
    expect(html).toContain('First step');
    expect(html).toContain('Second step');
  });

  it('draws paged steps with every step in the page, the first one shown, and a count', () => {
    const html = renderToStaticMarkup(
      <Steps paged>
        <Step>
          <h3>Make a key</h3>
        </Step>
        <Step>
          <h3>Create the project</h3>
        </Step>
      </Steps>,
    );
    expect(html).toContain('Make a key');
    expect(html).toContain('Create the project');
    expect(html).toContain('1 of 2');
    expect(html).toContain('Next: Create the project');
    expect(html).toContain('aria-label="Next step"');
  });

  it('folds a long code block and leaves a short one whole', () => {
    expect(renderToStaticMarkup(block(...Array.from({ length: 30 }, (_, i) => `line ${i}`)))).toContain('Show all 30 lines');
    expect(renderToStaticMarkup(block('one', 'two'))).not.toContain('Show all');
  });

  it('draws a command and its output as one body under a Terminal header, folded like any block', () => {
    const short = renderToStaticMarkup(
      <Terminal>
        {block('example whoami')}
        {block('owner')}
      </Terminal>,
    );
    expect(short).toContain('Terminal');
    expect(short).toContain('docs-kit-terminal-output');
    expect(short).not.toContain('<details');
    expect(short).not.toContain('Show all');
    const long = renderToStaticMarkup(
      <Terminal>
        {block('example list jobs')}
        {block(...Array.from({ length: 30 }, (_, i) => `job ${i}`))}
      </Terminal>,
    );
    expect(long).toContain('Show all 31 lines');
    expect(long).not.toContain('<details');
  });

  it('draws a type table with its field names and types', () => {
    const html = renderToStaticMarkup(
      <TypeTable type={{ title: { description: 'The title.', type: 'string', required: true } }} />,
    );
    expect(html).toContain('title');
    expect(html).toContain('string');
  });

  it('draws an accordion with its title', () => {
    const html = renderToStaticMarkup(
      <Accordions type="single">
        <Accordion title="Why">Because.</Accordion>
      </Accordions>,
    );
    expect(html).toContain('Why');
  });

  it('draws a file tree', () => {
    const html = renderToStaticMarkup(
      <Files>
        <Folder name="docs" defaultOpen>
          <File name="index.mdx" />
        </Folder>
      </Files>,
    );
    expect(html).toContain('docs');
    expect(html).toContain('index.mdx');
  });

  it('draws a table in the box the stylesheet reads its width from', () => {
    const html = renderToStaticMarkup(
      <Table>
        <tbody>
          <tr>
            <td>Cell</td>
          </tr>
        </tbody>
      </Table>,
    );
    expect(html).toMatch(/^<div class="docs-kit-table [^"]*"><table>/);
  });

  it('takes a site\'s own component over the kit\'s of the same name, and keeps the rest', () => {
    const Own = () => <aside>Own callout</aside>;
    const map = getDocsKitMDXComponents({ Callout: Own, Extra: () => <i>extra</i> });
    expect(map.Callout).toBe(Own);
    expect(map.Extra).toBeDefined();
    expect(map.Steps).toBe(Steps);
  });
});
