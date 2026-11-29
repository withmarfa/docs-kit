import { parseCodeBlockAttributes } from 'fumadocs-core/mdx-plugins';
import type { LLMsOptions } from 'fumadocs-core/mdx-plugins/remark-llms';
import { gfmTableToMarkdown } from 'mdast-util-gfm-table';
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
    const body = `**${attribute('title') ?? ''}.** ${inner()}`;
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

/**
 * The options of the Markdown copy of each page, which agents read at
 * `<page>.md`, through a docs MCP server and in `llms-full.txt`. Give them to
 * `defineDocs({ docs: { postprocess: { includeProcessedMarkdown: llmsOptions() } } })`.
 *
 * Layout components give way to their content, a few become plain Markdown, and
 * the visuals are left out: a page's prose carries every fact a visual shows. A
 * component the copy does not know, given a `label`, is written as that label
 * on a "Figure:" line.
 */
export function llmsOptions(config: LlmsConfig = {}): LLMsOptions {
  const wrappers = new Set([...WRAPPERS, ...(config.wrappers ?? [])]);
  const rewrites = { ...REWRITES, ...config.rewrites };
  const rewritten = new Set([...Object.keys(rewrites), ...KEPT]);

  return {
    // Tables without column alignment: padding each cell to its column's width
    // would make the copies, and so llms-full.txt, about a fifth spaces and
    // dashes. A later extension's handlers replace remark-gfm's.
    extensions: [gfmTableToMarkdown({ tablePipeAlign: false })],
    filterElement(node) {
      if (!isJsx(node) || !node.name) return true;
      if (rewritten.has(node.name)) return true;
      if (wrappers.has(node.name)) return 'children-only';
      return attributeOf(node, 'label') !== undefined;
    },
    stringify(node, parent, state, info) {
      // A fenced block with a note or a status chip in its header: the header's
      // words come first, so an agent loses nothing the page shows.
      if (node.type === 'code') {
        const code = node as unknown as { meta?: string | null };
        const clean = stripNotation(node.value as string);
        const bare = clean === node.value ? node : { ...node, value: clean };
        const { rest, attributes } = parseCodeBlockAttributes(code.meta ?? '', ['title', 'note', 'status']);
        const extra =
          typeof attributes.note === 'string'
            ? attributes.note
            : attributes.status != null
              ? statusLabel(String(attributes.status))
              : undefined;
        if (extra === undefined) return bare === node ? undefined : state.handle(bare as never, parent as never, state, info);
        const label = typeof attributes.title === 'string' ? `${attributes.title} (${extra})` : extra;
        const fence = state.handle({ ...bare, meta: rest.trim() || null } as never, parent as never, state, info);
        return `${label}:\n\n${fence}`;
      }
      if (!isJsx(node) || !node.name) return undefined;
      const rewrite = rewrites[node.name];
      if (!rewrite) {
        const label = wrappers.has(node.name) ? undefined : attributeOf(node, 'label');
        return label === undefined ? undefined : `Figure: ${label}`;
      }
      // A component written on one line holds phrasing, not paragraphs, and
      // writing that as flow would break the text at each inline element.
      const inline = node.children.every((child) => !FLOW.has(child.type));
      return rewrite({
        node,
        attribute: (name) => attributeOf(node, name),
        inner: () =>
          (inline
            ? state.containerPhrasing({ type: 'paragraph', children: node.children } as never, info)
            : state.containerFlow(node as never, info)
          ).trim(),
        flow: (children) => state.containerFlow({ type: 'root', children } as never, info).trim(),
      });
    },
  };
}
