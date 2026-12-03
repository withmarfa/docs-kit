import { parseCodeBlockAttributes, rehypeCodeDefaultOptions, type RehypeCodeOptions } from 'fumadocs-core/mdx-plugins';

/**
 * The options for Fumadocs's code highlighting, for `mdxOptions.rehypeCodeOptions`; `langs` adds a site's own.
 * `yaml`, `markdown` and `json` are always loaded: the server and browser compile pages in different orders, so Markdown frontmatter could colour differently and fail hydration.
 * A fenced block's header also takes `note="..."` and `status="200"`, which Fumadocs ignores, so they are read here and passed on as props.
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
