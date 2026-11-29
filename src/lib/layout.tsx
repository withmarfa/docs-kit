import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import type { HeaderLink } from '../components/docs-header';
import { GitHubIcon } from '../components/site-header';
import { ThemeSwitch } from '../components/theme-switch';

export type BaseOptionsConfig = {
  /** The site's name in the phone menu. */
  title: string;
  /** Where the name links to. Defaults to the root. */
  url?: string;
  /** The repository the phone menu's GitHub link opens. It comes first, as in the top bar. */
  githubUrl?: string;
  /** Icon links in the phone menu's footer, beside the GitHub link. */
  links?: HeaderLink[];
};

// The top bar is the layouts' `header` slot (DocsHeader), which places its own
// links. These options feed what the layouts still draw themselves: the phone
// menu's footer, which shows the icon links and the appearance control.
// Fumadocs puts the GitHub link last, after the site's own. The bar puts it
// first, so it is made one of the links here and goes first in the menu too.
export function baseOptions({ title, url = '/', githubUrl, links = [] }: BaseOptionsConfig): BaseLayoutProps {
  const icons = [...(githubUrl ? [{ label: 'GitHub', href: githubUrl, icon: <GitHubIcon /> }] : []), ...links];
  return {
    nav: { title, url },
    links: icons.map((link) => ({
      type: 'icon',
      label: link.label,
      text: link.label,
      url: link.href,
      icon: link.icon,
      external: true,
    })),
    slots: { themeSwitch: ThemeSwitch },
  };
}
