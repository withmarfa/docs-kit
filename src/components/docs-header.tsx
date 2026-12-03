import { useNotebookLayout } from 'fumadocs-ui/layouts/notebook';
import { Menu, X } from 'lucide-react';
import { useEffect, useRef, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { cn } from '../lib/cn';
import { HomeMenu } from './home-menu';
import { SectionNav, type Section } from './section-nav';
import { sidebarWithSections } from './sidebar-sections';
import { HeaderBar, IconLink, SearchButton, iconButton } from './site-header';
import { ThemeSwitch } from './theme-switch';

export type HeaderLink = { label: string; href: string; icon: ReactNode };

/** What a site puts in its top bar. */
export type DocsHeaderSite = {
  /** The site's name, on the left. It links to `href`. */
  title: string;
  /** A mark drawn before the title, inside the same link. Hide it from assistive technology with `alt=""` or `aria-hidden`. */
  logo?: ReactNode;
  /** A line after the title in the muted color and a step smaller, such as "by Example". It hides below 640px. */
  byline?: string;
  /** Where the name links to. Defaults to the root. */
  href?: string;
  /** The pills in the middle. Left out, the bar has none. */
  sections?: Section[];
  /** The icon links, in order. They drop out below 1024px. */
  links?: HeaderLink[];
  /** Controls of the site's own, ahead of the links. A control hides itself where it must. */
  extra?: ReactNode;
};

export function DocsHeader({ site, ...props }: ComponentProps<'header'> & { site: DocsHeaderSite }) {
  const { slots } = useNotebookLayout();
  const sidebar = slots.sidebar;
  const drawer = sidebar?.useSidebar?.();
  const open = drawer?.open ?? false;
  const toggle = useRef<HTMLButtonElement>(null);
  useDrawerFocus(open, toggle, () => drawer?.setOpen(false));

  return (
    <header
      id="nd-subnav"
      {...props}
      className={cn(
        'sticky top-(--fd-docs-row-1) z-10 bg-fd-background/80 backdrop-blur-sm [grid-area:header] layout:[--fd-header-height:--spacing(14)]',
        // Above the drawer and its overlay (z-40), under the search dialog (z-50) that the bar's own button opens.
        open && 'max-md:z-[45]',
        props.className,
      )}
    >
      <HeaderBar
        title={site.title}
        href={site.href ?? '/'}
        logo={site.logo}
        byline={site.byline}
        center={site.sections ? <SectionNav sections={site.sections} /> : undefined}
        actions={
          <DocsActions site={site}>
            {sidebar ? (
              // `styles.css` hides the drawer's own close button, which leaves one control to announce.
              <sidebar.trigger ref={toggle} className={cn(iconButton, 'md:hidden')}>
                {open ? <X strokeWidth={1.75} /> : <Menu strokeWidth={1.75} />}
              </sidebar.trigger>
            ) : null}
          </DocsActions>
        }
      />
    </header>
  );
}

const DRAWER = '#nd-sidebar-mobile';

// The drawer mounts a frame after `open` changes, so the link is looked up then. Fumadocs' own Escape handler also closing it is harmless.
function useDrawerFocus(open: boolean, toggle: RefObject<HTMLButtonElement | null>, close: () => void) {
  const opened = useRef(false);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (open) {
      opened.current = true;
      const frame = requestAnimationFrame(() =>
        (
          document.querySelector<HTMLElement>(`${DRAWER} a[aria-current], ${DRAWER} a[data-active="true"]`) ??
          document.querySelector<HTMLElement>(`${DRAWER} a`)
        )?.focus(),
      );
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && !event.defaultPrevented) closeRef.current();
      };
      document.addEventListener('keydown', onKey);
      return () => {
        cancelAnimationFrame(frame);
        document.removeEventListener('keydown', onKey);
      };
    }
    if (opened.current) {
      opened.current = false;
      const active = document.activeElement;
      if (!active || active === document.body || active.closest(DRAWER)) toggle.current?.focus();
    }
  }, [open, toggle]);
}

export function DocsActions({ site, children }: { site: DocsHeaderSite; children?: ReactNode }) {
  return (
    <>
      {site.extra}
      {site.links?.map((link) => (
        <IconLink key={link.label} label={link.label} href={link.href} className="max-lg:hidden">
          {link.icon}
        </IconLink>
      ))}
      <ThemeSwitch className={children ? 'max-md:hidden' : undefined} />
      <SearchButton />
      {children}
    </>
  );
}

export function DocsHomeHeader({ site, ...props }: ComponentProps<'header'> & { site: DocsHeaderSite }) {
  return (
    <header
      {...props}
      className={cn('sticky top-0 z-40 bg-fd-background/80 backdrop-blur-sm', props.className)}
    >
      <HeaderBar
        title={site.title}
        href={site.href ?? '/'}
        logo={site.logo}
        byline={site.byline}
        center={site.sections ? <SectionNav sections={site.sections} /> : undefined}
        actions={
          <DocsActions site={site}>
            <HomeMenu site={site} />
          </DocsActions>
        }
      />
    </header>
  );
}

/**
 * The header slots for one site: `slots={{ ...layout.slots, header: DocsHeader }}`. Call it once, at module scope, so each slot keeps one identity.
 * `sidebar` is undefined for a site with no sections. Pass it as `slots.sidebar` and set `tabs={false}`, or the drawer also shows Fumadocs's tab dropdown.
 */
export function createDocsHeaders(site: DocsHeaderSite) {
  return {
    DocsHeader: (props: ComponentProps<'header'>) => <DocsHeader site={site} {...props} />,
    DocsHomeHeader: (props: ComponentProps<'header'>) => <DocsHomeHeader site={site} {...props} />,
    sidebar: site.sections?.length ? sidebarWithSections(site.sections) : undefined,
  };
}
