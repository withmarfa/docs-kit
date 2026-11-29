import { parseCodeBlockAttributes, rehypeCodeDefaultOptions, type RehypeCodeOptions } from 'fumadocs-core/mdx-plugins';

/**
 * The options for Fumadocs's code highlighting, for `mdxOptions.rehypeCodeOptions`.
 *
 * Shiki loads a language the first time a block uses it, and Markdown colours
 * its frontmatter with YAML only when YAML is already loaded. The server and
 * the browser compile pages in different orders, so a Markdown block could be
 * coloured differently on each and fail hydration. Loading `yaml`, `markdown`
 * and `json` up front gives every build the same highlighting; `langs` adds a
 * site's own, such as a custom grammar. JSON stays in the list because a
 * grammar that embeds it needs it loaded.
 *
 * A fenced block's header takes `title="Response"` as its label, and two more
 * attributes beside Copy: `note="Server-sent events"`, a lighter note, and
 * `status="200"`, a chip that reads "200 OK". Fumadocs only reads the names it
 * knows, so these two are read here and handed on as props of the block.
 */
export function codeOptions({ langs = [] }: { langs?: NonNullable<RehypeCodeOptions['langs']> } = {}): RehypeCodeOptions {
  return {
    ...rehypeCodeDefaultOptions,
    langs: ['yaml', 'markdown', 'json', ...langs],
    parseMetaString(meta, node, tree) {
      const header = parseCodeBlockAttributes(meta, ['note', 'status']);
      return { ...rehypeCodeDefaultOptions.parseMetaString?.(header.rest, node, tree), ...header.attributes };
    },
  };
}
