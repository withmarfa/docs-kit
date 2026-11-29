import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import type { HeaderLink } from '../components/docs-header';
import { ThemeSwitch } from '../components/theme-switch';

export type BaseOptionsConfig = {
  /** The site's name in the phone menu. */
  title: string;
  /** Where the name links to. Defaults to the root. */
  url?: string;
  /** The repository the layout's GitHub link opens. */
  githubUrl?: string;
  /** Icon links in the phone menu's footer, beside the GitHub link. */
  links?: HeaderLink[];
};

// The top bar is the layouts' `header` slot (DocsHeader), which places its own
// links. These options feed what the layouts still draw themselves: the phone
// menu's footer, which shows the icon links and the appearance control.
export function baseOptions({ title, url = '/', githubUrl, links = [] }: BaseOptionsConfig): BaseLayoutProps {
  return {
    nav: { title, url },
    links: links.map((link) => ({
      type: 'icon',
      label: link.label,
      text: link.label,
      url: link.href,
      icon: link.icon,
      external: true,
    })),
    ...(githubUrl ? { githubUrl } : {}),
    slots: { themeSwitch: ThemeSwitch },
  };
}
