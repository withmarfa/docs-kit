import { createShikiHighlighter, type ShikiHighlighter } from 'fumadocs-core/highlight/shiki';
import type { BundledLanguage, BundledTheme, LanguageInput, SpecialLanguage, ThemeRegistrationAny } from 'shiki';

export type CodeLanguage = LanguageInput | BundledLanguage | SpecialLanguage;

export interface CodeColors {
  /** Grammars to load besides Shiki's own. */
  langs?: CodeLanguage[];
  /** The colors in light and in dark mode. Defaults to GitHub's. */
  themes?: { light: BundledTheme | ThemeRegistrationAny; dark: BundledTheme | ThemeRegistrationAny };
}

/**
 * The highlighter of every code block, for what a site highlights outside MDX, such as `createOpenAPIPageBase({ highlighter })`.
 * Shiki and its languages load when the first block needs them, so a page without code carries neither.
 */
export function shikiHighlighter({ langs = [], themes = { light: 'github-light', dark: 'github-dark' } }: CodeColors = {}): ShikiHighlighter {
  return createShikiHighlighter(
    async () => {
      const { createHighlighter, createJavaScriptRegexEngine } = await import('shiki');
      return createHighlighter({ langs, themes: [], engine: createJavaScriptRegexEngine() });
    },
    { themes, defaultColor: false },
  );
}
