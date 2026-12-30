import { parseCodeBlockAttributes } from 'fumadocs-core/mdx-plugins/codeblock-utils';
import { rehypeCodeDefaultOptions, rehypeCodeFromHighlighter } from 'fumadocs-core/mdx-plugins/rehype-code.core';
import { bundledLanguages, isSpecialLang } from 'shiki';
import { shikiHighlighter, type CodeColors, type CodeLanguage } from './shiki-highlighter';

const defaults = rehypeCodeDefaultOptions();

const namesOf = (lang: CodeLanguage): string[] => {
  if (typeof lang === 'string') return [lang];
  return 'name' in lang && typeof lang.name === 'string' ? [lang.name, ...('aliases' in lang && Array.isArray(lang.aliases) ? lang.aliases : [])] : [];
};

/**
 * The rehype plugin that highlights fenced blocks with Shiki. Put it first in `rehypePlugins` and set `rehypeCodeOptions: false`, or Fumadocs highlights the blocks before it.
 * `langs` adds a site's own grammars, each with a `name`. A block in a language that neither Shiki nor `langs` has stops the build.
 */
export function codePlugin({ langs = [], themes }: CodeColors = {}) {
  const own = new Set(langs.flatMap(namesOf));
  return () =>
    rehypeCodeFromHighlighter(
      ({ transformers }) => {
        // `yaml`, `markdown` and `json` are always loaded: a block embeds only what is loaded, so frontmatter in Markdown would color by which page compiled first.
        const shiki = shikiHighlighter({ langs: ['yaml', 'markdown', 'json', ...langs], themes }).override({ transformers });
        return {
          async loadLanguage(...names) {
            const unknown = names.find((name) => !own.has(name) && !(name in bundledLanguages) && !isSpecialLang(name));
            if (unknown) throw new Error(`Unknown language "${unknown}" in a code block. Correct it, or add its grammar to \`langs\`.`);
            await shiki.loadLanguage(...names);
          },
          codeToHast: shiki.codeToHast,
        };
      },
      {
        ...defaults,
        // The kit's code blocks draw no language icon.
        icon: false,
        tokens: 'html',
        parseMetaString(meta, node, tree) {
          const header = parseCodeBlockAttributes(meta, ['note', 'status']);
          return { ...defaults.parseMetaString?.(header.rest, node, tree), ...header.attributes };
        },
      },
    );
}
