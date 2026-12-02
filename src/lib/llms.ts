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
function codeCopy(node: Tree & { lang?: string | null; meta?: string | null; value: string; data?: { tab?: unknown } }): string | undefined {
  const clean = stripNotation(node.value);
  // `remarkCodeTab` reads `tab=` and `tab-group=` off the block into a tab around
  // it, which the copy writes as a label; the page's source still holds them.
  const tabbed = typeof node.data?.tab === 'string';
  const meta = parseCodeBlockAttributes(node.meta ?? '', ['tab', 'tab-group']).rest.trim();
  // A note or a status chip in the header: its words come first, so an agent
  // loses nothing the page shows.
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

/** The delimiter row cell of a column: as short as it can be, keeping its alignment. */
function delimiter(align: string | null | undefined): string {
  return align === 'center' ? ':-:' : align === 'left' ? ':-' : align === 'right' ? '-:' : '-';
}

/** Whether a node has a place in the page's source, which a node a plugin adds lacks. */
function placed(node: Tree): boolean {
  const { position } = node as { position?: { start: { offset?: number }; end: { offset?: number } } };
  return position?.start.offset !== undefined && position.end.offset !== undefined;
}

/** The first and last nodes under a node that have a place in the source, looking through the nodes that have none. */
function ends(node: Tree): [Tree, Tree] | undefined {
  const spans = (node.children ?? []).flatMap((child) => (placed(child) ? [[child, child] as [Tree, Tree]] : (ends(child) ?? [])));
  return spans.length ? [spans[0][0], spans[spans.length - 1][1]] : undefined;
}

/** Stands for an element's content in the text its rewrite makes, to tell that text from the content. */
const CONTENT = '\0';

/**
 * A table with each cell as it is written, in the form the Markdown copy uses:
 * padding every cell to its column's width would make the copies, and so
 * llms-full.txt, about a fifth spaces and dashes.
 */
function tableCopy(node: Tree & { align?: (string | null)[] }, cell: (cell: Tree) => string): string {
  const rows = (node.children ?? []).map((row) => (row.children ?? []).map((item) => cell(item).replace(/\s*\n\s*/g, ' ').trim()));
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
  const [header = [], ...body] = rows;
  return [line(header), line(header.map((_, i) => delimiter(node.align?.[i]))), ...body.map(line)].join('\n');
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
 *
 * A node another plugin adds, such as the tab Fumadocs makes around a block
 * with `tab=`, has no place in the source and so cannot be edited. The copy
 * writes what its rewrite puts around its content as an edit to the first and
 * last nodes inside it that do.
 */
export function llmsCopy(config: LlmsConfig = {}): LlmsCopy {
  const wrappers = new Set([...WRAPPERS, ...(config.wrappers ?? [])]);
  const rewrites = { ...REWRITES, ...config.rewrites };
  const rewriteOf = (name: string) => (Object.hasOwn(rewrites, name) ? rewrites[name] : undefined);
  const known = (name: string) => rewriteOf(name) !== undefined || wrappers.has(name);

  /** The Markdown of a node: its source, or for a node another plugin added, what it is written as. */
  const copyOf = (node: Tree, s: Stringifier): string => {
    if (placed(node)) return s.stringify(node as Node);
    if (isJsx(node)) return render(contextOf(node, s));
    const { value } = node as { value?: unknown };
    if (typeof value === 'string') return node.type === 'inlineCode' ? `\`${value}\`` : value;
    return (node.children ?? []).map((child) => copyOf(child, s)).join('');
  };

  /** The nodes as Markdown blocks. */
  const flow = (children: Tree[], s: Stringifier): string =>
    children
      .map((child) => copyOf(child, s))
      .filter(Boolean)
      .join('\n\n')
      .trim();

  /** What a component's rewrite is given, over the source the copy is written from. */
  const contextOf = (node: JsxElement, s: Stringifier): RewriteContext => ({
    node,
    attribute: (name) => attributeOf(node, name),
    // A component written on one line holds phrasing, not paragraphs, and
    // writing that as blocks would break the text at each inline element.
    inner: () =>
      node.children.some((child) => FLOW.has(child.type))
        ? flow(node.children as Tree[], s)
        : placed(node)
          ? s.inner(node as Node).trim()
          : (node.children as Tree[]).map((child) => copyOf(child, s)).join('').trim(),
    flow: (children) => flow(children as Tree[], s),
  });

  /** The Markdown a component is copied as. */
  const render = (context: RewriteContext): string => {
    const name = context.node.name ?? '';
    const rewrite = rewriteOf(name);
    if (rewrite) return rewrite(context);
    if (wrappers.has(name)) return context.inner();
    const label = context.attribute('label');
    return label === undefined ? '' : `Figure: ${label}`;
  };

  /** The text an element's rewrite writes before and after its content, when it writes the content once. */
  const framing = (node: JsxElement): [string, string] | undefined => {
    const parts = render({ node, attribute: (name) => attributeOf(node, name), inner: () => CONTENT, flow: () => CONTENT }).split(CONTENT);
    return parts.length === 2 && (parts[0] || parts[1]) ? [parts[0], parts[1]] : undefined;
  };

  const plugin = () => (tree: Tree, file: Source) => {
    /** The text to write around the copy of a node, for the elements another plugin put around it. */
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
        // Another plugin added this element, so it has no place in the source to edit:
        // the text its rewrite puts around the content goes around the nodes inside that do.
        const span = known(element.name!) ? ends(node) : undefined;
        const text = span && framing(element);
        if (span && text) {
          const [first, last] = span;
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
            // A cell holding a node another plugin added is written from its children, as its source lacks them.
            (cell.children ?? []).some((child) => !placed(child))
              ? (cell.children ?? []).map((child) => copyOf(child, s)).join('')
              : s.inner(cell as Node),
          ),
        );
      }
      for (const child of node.children ?? []) visit(child);
      // A node that starts or ends such an element and was not edited above still takes the text around it.
      if (around.has(node) && placed(node)) edit(node, (s) => s.stringify(node as Node));
    };
    visit(tree);
  };

  // `output: 'string'` keeps the copy a string written when the page is built,
  // which Fumadocs does not do for a content source that renders pages for
  // props, where a component's own Markdown form would replace these edits.
  return { options: { output: 'string' }, plugin };
}
