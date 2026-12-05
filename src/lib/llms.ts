import { parseCodeBlockAttributes } from 'fumadocs-core/mdx-plugins';
import type { LLMsOptions } from 'fumadocs-core/mdx-plugins/remark-llms';
import { replaceSource, type Stringifier } from 'fumadocs-core/mdx-plugins/stringifier';
import { statusLabel } from './http-status';

/** The part of an MDX JSX node the copy reads, in mdast-util-mdx's shape. */
export type JsxElement = {
  type: 'mdxJsxFlowElement' | 'mdxJsxTextElement';
  name: string | null;
  attributes: { type: string; name?: string; value?: unknown }[];
  children: { type: string }[];
};

export interface RewriteContext {
  node: JsxElement;
  /** The value of a string attribute, or `undefined`. */
  attribute(name: string): string | undefined;
  /** The element's children as Markdown: phrasing when they hold no block, flow otherwise. */
  inner(): string;
  /** The given nodes as Markdown blocks. */
  flow(children: { type: string }[]): string;
}

/** The Markdown a component is copied as. */
export type Rewrite = (context: RewriteContext) => string;

export interface LlmsConfig {
  /** More components that only arrange their content: the copy keeps the content. */
  wrappers?: string[];
  /**
   * More components, or replacements for the kit's, that the copy writes in a
   * Markdown form of their own. A site's rewrite wins over the kit's of the
   * same name.
   */
  rewrites?: Record<string, Rewrite>;
}

const FLOW = new Set([
  'paragraph',
  'heading',
  'code',
  'list',
  'table',
  'blockquote',
  'thematicBreak',
  'html',
  'mdxJsxFlowElement',
  'mdxFlowExpression',
]);

export function isJsx(node: { type: string }): node is JsxElement {
  return node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement';
}

export function attributeOf(node: JsxElement, name: string): string | undefined {
  for (const attr of node.attributes) {
    if (attr.type === 'mdxJsxAttribute' && attr.name === name && typeof attr.value === 'string') {
      return attr.value;
    }
  }
  return undefined;
}

function fileTree(node: JsxElement, depth = 0): string[] {
  const lines: string[] = [];
  for (const child of node.children) {
    if (!isJsx(child)) continue;
    const name = attributeOf(child, 'name');
    if (child.name === 'Folder' && name) {
      lines.push(`${'  '.repeat(depth)}${name}/`);
      lines.push(...fileTree(child, depth + 1));
    } else if (child.name === 'File' && name) {
      lines.push(`${'  '.repeat(depth)}${name}`);
    } else {
      lines.push(...fileTree(child, depth));
    }
  }
  return lines;
}

const WRAPPERS = ['Tabs', 'CodeBlockTabs', 'Steps', 'Step', 'Accordions', 'Cards'];

const REWRITES: Record<string, Rewrite> = {
  Tab: ({ attribute, inner }) => `**${attribute('value') ?? ''}**\n\n${inner()}`,
  CodeBlockTab: ({ attribute, inner }) => `**${attribute('value') ?? ''}**\n\n${inner()}`,
  Accordion: ({ attribute, inner }) => `**${attribute('title') ?? ''}**\n\n${inner()}`,
  Card: ({ attribute, inner }) => {
    const text = inner().replace(/\s+/g, ' ');
    return `- [${attribute('title') ?? ''}](${attribute('href') ?? ''})${text ? `: ${text}` : ''}`;
  },
  Callout: ({ attribute, inner }) => {
    const text = inner();
    // A fence must open its own line, or the copy loses the code block.
    const body = `**${attribute('title') ?? ''}.**${/^(```|~~~)/.test(text) ? '\n\n' : ' '}${text}`;
    return body
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n');
  },
  Terminal: ({ node, flow }) => {
    // Labelled so an agent does not take the output for more commands.
    const [command, ...output] = node.children.filter((child) => child.type === 'code');
    return output.length ? `${flow([command])}\n\nOutput:\n\n${flow(output)}` : flow([command]);
  },
  Files: ({ node }) => ['```text', ...fileTree(node), '```'].join('\n'),
};

// A Shiki notation comment in any comment syntax. The page's HTML drops it, but the Markdown copy is written from the source.
const NOTATION = /[ \t]*(?:\/\/|\/\*|<!--|#|--|;|%)?[ \t]*\[!code [^\]\n]*\](?:[ \t]*(?:\*\/|-->))?/g;

/** The code with its notation comments removed, and the lines that held only a comment. */
export function stripNotation(code: string): string {
  return code
    .split('\n')
    .flatMap((line) => {
      const stripped = line.replace(NOTATION, '');
      return stripped === line || stripped.trim() !== '' ? [stripped] : [];
    })
    .join('\n');
}

// Kept in the tree for `Files` to read, though the copy never writes them itself.
const KEPT = ['Folder', 'File'];

type Tree = { type: string; children?: Tree[] };
type Source = Parameters<typeof replaceSource>[0];
type Node = Parameters<typeof replaceSource>[1];

function fence(lang: string | null | undefined, meta: string, value: string): string {
  const info = [lang, meta].filter(Boolean).join(' ');
  const marker = info.includes('`') ? '~' : '`';
  const longest = Math.max(0, ...[...value.matchAll(new RegExp(`${marker}+`, 'g'))].map((run) => run[0].length));
  const bar = marker.repeat(Math.max(3, longest + 1));
  return `${bar}${info}\n${value}\n${bar}`;
}

function codeCopy(node: Tree & { lang?: string | null; meta?: string | null; value: string; data?: { tab?: unknown } }): string | undefined {
  const clean = stripNotation(node.value);
  const tabbed = typeof node.data?.tab === 'string';
  const meta = parseCodeBlockAttributes(node.meta ?? '', ['tab', 'tab-group']).rest.trim();
  const { rest, attributes } = parseCodeBlockAttributes(meta, ['title', 'note', 'status']);
  const extra =
    typeof attributes.note === 'string'
      ? attributes.note
      : attributes.status != null
        ? statusLabel(String(attributes.status))
        : undefined;
  if (extra === undefined) return clean === node.value && !tabbed ? undefined : fence(node.lang, meta, clean);
  const label = typeof attributes.title === 'string' ? `${attributes.title} (${extra})` : extra;
  return `${label}:\n\n${fence(node.lang, rest.trim(), clean)}`;
}

function delimiter(align: string | null | undefined): string {
  return align === 'center' ? ':-:' : align === 'left' ? ':-' : align === 'right' ? '-:' : '-';
}

function placed(node: Tree): boolean {
  const { position } = node as { position?: { start: { offset?: number }; end: { offset?: number } } };
  return position?.start.offset !== undefined && position.end.offset !== undefined;
}

function ends(node: Tree): [Tree, Tree] | undefined {
  const spans = (node.children ?? []).flatMap((child) => (placed(child) ? [[child, child] as [Tree, Tree]] : (ends(child) ?? [])));
  return spans.length ? [spans[0][0], spans[spans.length - 1][1]] : undefined;
}

const CONTENT = '\0';

// Cells are not padded to their column's width: that made the copies, and llms-full.txt, about a fifth spaces and dashes.
function tableCopy(node: Tree & { align?: (string | null)[] }, cell: (cell: Tree) => string): string {
  const rows = (node.children ?? []).map((row) => (row.children ?? []).map((item) => cell(item).replace(/\s*\n\s*/g, ' ').trim()));
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  const [header = [], ...body] = rows;
  return [line(header), line(header.map((_, i) => delimiter(node.align?.[i]))), ...body.map(line)].join('\n');
}

/** The two parts of a site's Markdown copy, used together. */
export interface LlmsCopy {
  /** Give them to `defineDocs({ docs: { postprocess: { includeProcessedMarkdown: llms.options } } })`. */
  options: LLMsOptions;
  /** The remark plugin that writes the copy. Add it to `remarkPlugins` in `defineConfig({ mdxOptions })`. */
  plugin: () => (tree: Tree, file: Source) => void;
}

/**
 * The Markdown copy of each page, read at `<page>.md`, through a docs MCP server and in `llms-full.txt`.
 * Layout components give way to their content, a few become plain Markdown, and visuals are left out.
 * A component the copy does not know, given a `label`, is written as that label on a "Figure:" line.
 */
export function llmsCopy(config: LlmsConfig = {}): LlmsCopy {
  const wrappers = new Set([...WRAPPERS, ...(config.wrappers ?? [])]);
  const rewrites = { ...REWRITES, ...config.rewrites };
  const rewriteOf = (name: string) => (Object.hasOwn(rewrites, name) ? rewrites[name] : undefined);
  const known = (name: string) => rewriteOf(name) !== undefined || wrappers.has(name);

  // Elements whose text is written around the nodes inside them, which already carry it when a parent writes them.
  const framed = new WeakSet<Tree>();

  const copyOf = (node: Tree, s: Stringifier): string => {
    if (placed(node)) return s.stringify(node as Node);
    if (isJsx(node)) return framed.has(node) ? contextOf(node, s).inner() : render(contextOf(node, s));
    const { value } = node as { value?: unknown };
    if (typeof value === 'string') return node.type === 'inlineCode' ? `\`${value}\`` : value;
    return (node.children ?? []).map((child) => copyOf(child, s)).join('');
  };

  const flow = (children: Tree[], s: Stringifier): string =>
    children
      .map((child) => copyOf(child, s))
      .filter(Boolean)
      .join('\n\n')
      .trim();

  const contextOf = (node: JsxElement, s: Stringifier): RewriteContext => ({
    node,
    attribute: (name) => attributeOf(node, name),
    // Phrasing written as blocks would break the text at each inline element.
    inner: () =>
      node.children.some((child) => FLOW.has(child.type))
        ? flow(node.children as Tree[], s)
        : placed(node)
          ? s.inner(node as Node).trim()
          : (node.children as Tree[]).map((child) => copyOf(child, s)).join('').trim(),
    flow: (children) => flow(children as Tree[], s),
  });

  const render = (context: RewriteContext): string => {
    const name = context.node.name ?? '';
    const rewrite = rewriteOf(name);
    if (rewrite) return rewrite(context);
    if (wrappers.has(name)) return context.inner();
    const label = context.attribute('label');
    return label === undefined ? '' : `Figure: ${label}`;
  };

  const framing = (node: JsxElement): [string, string] | undefined => {
    const parts = render({ node, attribute: (name) => attributeOf(node, name), inner: () => CONTENT, flow: () => CONTENT }).split(CONTENT);
    return parts.length === 2 && (parts[0] || parts[1]) ? [parts[0], parts[1]] : undefined;
  };

  const plugin = () => (tree: Tree, file: Source) => {
    const around = new Map<Tree, { before: string; after: string }>();
    const edit = (node: Tree, text: string | ((s: Stringifier) => string)) => {
      const frame = around.get(node);
      around.delete(node);
      const write = (s: Stringifier) => (typeof text === 'string' ? text : text(s));
      replaceSource(file, node as Node, frame ? (s) => frame.before + write(s) + frame.after : text, 'markdown');
    };

    const visit = (node: Tree) => {
      const element = isJsx(node) && node.name && !KEPT.includes(node.name) ? node : undefined;
      if (element && placed(node)) {
        edit(node, (s) => render(contextOf(element, s)));
      } else if (element) {
        // An element another plugin added has no place in the source, so its text goes around the nodes inside that do.
        const span = known(element.name!) ? ends(node) : undefined;
        const text = span && framing(element);
        if (span && text) {
          const [first, last] = span;
          framed.add(node);
          const start = around.get(first) ?? { before: '', after: '' };
          around.set(first, { before: start.before + text[0], after: start.after });
          const end = around.get(last) ?? { before: '', after: '' };
          around.set(last, { before: end.before, after: text[1] + end.after });
        }
      } else if (node.type === 'code' && placed(node)) {
        const text = codeCopy(node as Parameters<typeof codeCopy>[0]);
        if (text !== undefined) edit(node, text);
      } else if (node.type === 'table' && placed(node)) {
        edit(node, (s) =>
          tableCopy(node, (cell) =>
            (cell.children ?? []).some((child) => !placed(child))
              ? (cell.children ?? []).map((child) => copyOf(child, s)).join('')
              : s.inner(cell as Node),
          ),
        );
      }
      for (const child of node.children ?? []) visit(child);
      if (around.has(node) && placed(node)) edit(node, (s) => s.stringify(node as Node));
    };
    visit(tree);
  };

  // Keeps the copy a string written at build time; a source that renders pages for props would replace these edits.
  return { options: { output: 'string' }, plugin };
}
