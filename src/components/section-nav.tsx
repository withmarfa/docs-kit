import Link from 'fumadocs-core/link';
import { useRouterState } from '@tanstack/react-router';
import { cn } from '../lib/cn';

/** A top-level section of a site, drawn as a pill in the top bar. `href` is the first page in its sidebar. */
export type Section = { label: string; href: string; matches: (pathname: string) => boolean };

/** A section as a site writes it. One with no `prefix` is the root's: it holds every page no other section claims. */
export type SectionSpec = { label: string; href: string; prefix?: string };

function isUnder(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Turns what a site writes into sections that know their pages. */
export function createSections(specs: SectionSpec[]): Section[] {
  const prefixes = specs.flatMap((spec) => (spec.prefix ? [spec.prefix] : []));
  return specs.map(({ label, href, prefix }) => ({
    label,
    href,
    matches: prefix
      ? (pathname) => isUnder(pathname, prefix)
      : (pathname) => !prefixes.some((other) => isUnder(pathname, other)),
  }));
}

/** The label of the section that holds a path, or `undefined` for a landing page or a 404. */
export function sectionFor(sections: Section[], pathname: string): string | undefined {
  return sections.find((section) => section.matches(pathname))?.label;
}

export function SectionNav({ sections }: { sections: Section[] }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const current = sectionFor(sections, pathname);

  return (
    <nav className="flex items-center gap-1" aria-label="Sections">
      {sections.map((section) => {
        const active = section.label === current;
        return (
          <Link
            key={section.label}
            href={section.href}
            data-active={active}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent/60 hover:text-fd-accent-foreground data-[active=true]:bg-fd-accent data-[active=true]:text-fd-accent-foreground"
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}

// No fill on the current row: the drawer's current page keeps the filled row, so the two do not both look selected.
export function SectionList({ sections, className }: { sections: Section[]; className?: string }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const current = sectionFor(sections, pathname);

  return (
    <nav className={cn('flex flex-col gap-0.5', className)} aria-label="Sections">
      {sections.map((section) => {
        const active = section.label === current;
        return (
          <Link
            key={section.label}
            href={section.href}
            data-current={active}
            aria-current={active ? 'true' : undefined}
            className="flex min-h-11 items-center rounded-lg px-3 text-[0.9375rem] font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent/60 hover:text-fd-accent-foreground data-[current=true]:font-semibold data-[current=true]:text-fd-foreground"
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
