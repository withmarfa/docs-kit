import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { countLines } from '../components/code';
import { codePlugin } from './code-plugin';

type Tree = Parameters<ReturnType<ReturnType<typeof codePlugin>>>[0];
type Node = { properties: Record<string, unknown>; children: Node[]; attributes: { name: string; value: { value: string } }[] };

// Reads what the MDX compiler gets: the `pre`, and its code as HTML inside one JSX attribute.
async function highlight(lang: string, code: string, meta = '', options?: Parameters<typeof codePlugin>[0]) {
  const inner = { type: 'element', tagName: 'code', properties: { className: [`language-${lang}`] }, data: { meta }, children: [{ type: 'text', value: code }] };
  const tree = { type: 'root', children: [{ type: 'element', tagName: 'pre', properties: {}, children: [inner] }] };
  await codePlugin(options)()(tree as Tree, undefined as never, () => {});
  const pre = (tree.children[0] as unknown as Node).children[0];
  const { value } = pre.children[0].attributes.find(({ name }) => name === 'dangerouslySetInnerHTML')!;
  return { props: pre.properties, html: JSON.parse(value.value.replace(/^\{__html:|\}$/g, '')) as string };
}

describe('codePlugin', () => {
  it('colors a block for light and dark with GitHub\'s themes', async () => {
    const { props, html } = await highlight('bash', 'curl -fsSL example.com');
    expect(props.class).toContain('shiki');
    expect(html).toContain('--shiki-light:');
    expect(html).toContain('--shiki-dark:');
  });

  it('takes a site\'s own themes', async () => {
    const theme = (name: string, color: string) => ({ name, type: 'light' as const, colors: { 'editor.foreground': color }, tokenColors: [] });
    const { props } = await highlight('json', '{}', '', { themes: { light: theme('one', '#123456'), dark: theme('two', '#abcdef') } });
    expect(JSON.stringify(props)).toMatch(/#123456.*#abcdef/i);
  });

  it('hands the note and the status on as props, and leaves the rest to Fumadocs', async () => {
    const { props } = await highlight('json', '{}', 'title="Response" note="Server-sent events" status="200"');
    expect(props).toMatchObject({ title: 'Response', note: 'Server-sent events', status: '200' });
  });

  it('gives no note or status to a block without them', async () => {
    const { props } = await highlight('json', '{}', 'title="Run"');
    expect(props).toMatchObject({ title: 'Run' });
    expect(props).not.toHaveProperty('note');
    expect(props).not.toHaveProperty('status');
  });

  it('marks lines a page flags: highlighted, added, removed and focused', async () => {
    const { html } = await highlight('ts', 'a // [!code highlight]\nb // [!code ++]\nc // [!code --]\nd // [!code focus]');
    for (const name of ['line highlighted', 'line diff add', 'line diff remove', 'line focused']) expect(html).toContain(name);
    expect(html).not.toContain('[!code');
  });

  it('keeps one line element for each line, which the fold counts', async () => {
    const { html } = await highlight('ts', 'const a = 1; // [!code ++]\n\nconst b = 2;');
    expect(countLines(createElement('pre', null, createElement('code', { dangerouslySetInnerHTML: { __html: html } })))).toBe(3);
  });

  it('colors the frontmatter of Markdown whichever page compiles first', async () => {
    const { html } = await highlight('markdown', '---\ntitle: Hello\n---');
    expect(html).toMatch(/<span[^>]*>title<\/span>/);
  });

  it('takes a site\'s own grammar, and refuses a language nobody has', async () => {
    const own = { name: 'own', scopeName: 'source.own', patterns: [{ match: '^:.*$', name: 'comment.line.own' }] };
    expect((await highlight('own', ': note', '', { langs: [own as never] })).html).toContain('#6A737D');
    await expect(highlight('own', ': note')).rejects.toThrow('Unknown language "own"');
  });
});
