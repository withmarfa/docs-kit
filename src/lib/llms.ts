import { parseCodeBlockAttributes } from 'fumadocs-core/mdx-plugins';
import type { LLMsOptions } from 'fumadocs-core/mdx-plugins/remark-llms';
import { replaceSource, type Stringifier } from 'fumadocs-core/mdx-plugins/stringifier';
import { statusLabel } from './http-status';

/** The part of an MDX JSX node the Markdown copy reads (mdast-util-mdx's shape). */
export type JsxElement = {
  type: 'mdxJsxFlowElement' | 'mdxJsxTextElement';
  name: string | null;
  attributes: { type: string; name?: string; value?: unknown }[];
  children: { type: string }[];
};

/** What a rewrite is given to write its Markdown. */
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

/** Node types that start a block, as opposed to text within one. */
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

/** A `Files` tree as indented lines, folders ending in a slash. */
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

/** Components that only arrange their content, which the kit's MDX components draw. */
const WRAPPERS = ['Tabs', 'CodeBlockTabs', 'Steps', 'Step', 'Accordions', 'Cards'];

/** Components the kit's copy writes in a Markdown form of its own. */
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
    // The command, then what it prints, labelled so an agent doesn't take the output for more commands.
    const [command, ...output] = node.children.filter((child) => child.type === 'code');
    return output.length ? `${flow([command])}\n\nOutput:\n\n${flow(output)}` : flow([command]);
  },
  Files: ({ node }) => ['```text', ...fileTree(node), '```'].join('\n'),
};

/**
 * A Shiki notation comment, `// [!code highlight]` or `# [!code ++]` and the
 * like, in any comment syntax a language has. The page's HTML drops the comment
 * when it marks the line; the Markdown copy is written from the source, so it
 * must drop it too.
 */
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

/** Elements the copy keeps in the tree although it never writes them itself: `Files` reads them. */
const KEPT = ['Folder', 'File'];

/** A node of the tree the plugin walks. */
type Tree = { type: string; children?: Tree[] };
type Source = Parameters<typeof replaceSource>[0];
type Node = Parameters<typeof replaceSource>[1];

/**
 * A fenced block as Markdown: the fence is longer than any run of its own
 * character in the code, and uses tildes when the info string holds a backtick.
 */
function fence(lang: string | null | undefined, meta: string, value: string): string {
  const info = [lang, meta].filter(Boolean).join(' ');
  const marker = info.includes('`') ? '~' : '`';
  const longest = Math.max(0, ...[...value.matchAll(new RegExp(`${marker}+`, 'g'))].map((run) => run[0].length));
  const bar = marker.repeat(Math.max(3, longest + 1));
  return `${bar}${info}\n${value}\n${bar}`;
}

/** The Markdown a fenced block is copied as, or `undefined` when its source already is that. */
function codeCopy(node: Tree & { lang?: string | null; meta?: string | null; value: string }): string | undefined {
  const clean = stripNotation(node.value);
  // A note or a status chip in the header: its words come first, so an agent
  // loses nothing the page shows.
  const { rest, attributes } = parseCodeBlockAttributes(node.meta ?? '', ['title', 'note', 'status']);
  const extra =
    typeof attributes.note === 'string'
      ? attributes.note
      : attributes.status != null
        ? statusLabel(String(attributes.status))
        : undefined;
  if (extra === undefined) return clean === node.value ? undefined : fence(node.lang, node.meta ?? '', clean);
  const label = typeof attributes.title === 'string' ? `${attributes.title} (${extra})` : extra;
  return `${label}:\n\n${fence(node.lang, rest.trim(), clean)}`;
}

/** The delimiter row cell of a column: as short as it can be, keeping its alignment. */
function delimiter(align: string | null | undefined): string {
  return align === 'center' ? ':-:' : align === 'left' ? ':-' : align === 'right' ? '-:' : '-';
}

/**
 * A table with each cell as it is written, in the form the Markdown copy uses:
 * padding every cell to its column's width would make the copies, and so
 * llms-full.txt, about a fifth spaces and dashes.
 */
function tableCopy(node: Tree & { align?: (string | null)[] }, s: Stringifier): string {
  const rows = (node.children ?? []).map((row) =>
    (row.children ?? []).map((cell) => s.inner(cell as Node).replace(/\s*\n\s*/g, ' ').trim()),
  );
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  const [header = [], ...body] = rows;
  return [line(header), line(header.map((_, i) => delimiter(node.align?.[i]))), ...body.map(line)].join('\n');
}

/** The element's children as Markdown blocks. */
function flow(children: { type: string }[], s: Stringifier): string {
  return children
    .map((child) => s.stringify(child as Node))
    .filter(Boolean)
    .join('\n\n')
    .trim();
}

/** What a component's rewrite is given, over the source the copy is written from. */
function contextOf(node: JsxElement, s: Stringifier): RewriteContext {
  return {
    node,
    attribute: (name) => attributeOf(node, name),
    // A component written on one line holds phrasing, not paragraphs, and
    // writing that as blocks would break the text at each inline element.
    inner: () => (node.children.some((child) => FLOW.has(child.type)) ? flow(node.children, s) : s.inner(node as Node).trim()),
    flow: (children) => flow(children, s),
  };
}

/** The two parts of a site's Markdown copy, which are used together. */
export interface LlmsCopy {
  /**
   * Give them to `defineDocs({ docs: { postprocess: { includeProcessedMarkdown: llms.options } } })`.
   * They ask for the Markdown as text, so the plugin's edits are what a page is copied as.
   */
  options: LLMsOptions;
  /**
   * The remark plugin that writes the copy. Add it to the site's `remarkPlugins`
   * in `defineConfig({ mdxOptions })`, so that it runs before the copy is made.
   */
  plugin: () => (tree: Tree, file: Source) => void;
}

/**
 * The Markdown copy of each page, which agents read at `<page>.md`, through a
 * docs MCP server and in `llms-full.txt`. Fumadocs writes the copy from the
 * page's own source, so the copy of a component, a fenced block and a table
 * is an edit to that source, made by a remark plugin before Fumadocs writes it.
 *
 * Layout components give way to their content, a few become plain Markdown, and
 * the visuals are left out: a page's prose carries every fact a visual shows. A
 * component the copy does not know, given a `label`, is written as that label
 * on a "Figure:" line.
 */
export function llmsCopy(config: LlmsConfig = {}): LlmsCopy {
  const wrappers = new Set([...WRAPPERS, ...(config.wrappers ?? [])]);
  const rewrites = { ...REWRITES, ...config.rewrites };

  const plugin = () => (tree: Tree, file: Source) => {
    const edit = (node: Tree, text: Parameters<typeof replaceSource>[2]) => replaceSource(file, node as Node, text, 'markdown');
    const visit = (node: Tree) => {
      if (node.type === 'code') {
        const text = codeCopy(node as Parameters<typeof codeCopy>[0]);
        if (text !== undefined) edit(node, text);
      } else if (node.type === 'table') {
        edit(node, (s) => tableCopy(node, s));
      } else if (isJsx(node) && node.name && !KEPT.includes(node.name)) {
        const name = node.name;
        const rewrite = Object.hasOwn(rewrites, name) ? rewrites[name] : undefined;
        if (rewrite) {
          edit(node, (s) => rewrite(contextOf(node, s)));
        } else if (wrappers.has(name)) {
          edit(node, (s) => contextOf(node, s).inner());
        } else {
          const label = attributeOf(node, 'label');
          edit(node, label === undefined ? '' : `Figure: ${label}`);
        }
      }
      for (const child of node.children ?? []) visit(child);
    };
    visit(tree);
  };

  // `output: 'string'` keeps the copy a string written when the page is built,
  // which Fumadocs does not do for a content source that renders pages for
  // props, where a component's own Markdown form would replace these edits.
  return { options: { output: 'string' }, plugin };
}
