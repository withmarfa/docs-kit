import { useRouterState } from '@tanstack/react-router';
import { Menu, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '../lib/cn';
import type { DocsHeaderSite } from './docs-header';
import { SectionList } from './section-nav';
import { IconLink, iconButton } from './site-header';
import { ThemeSwitch } from './theme-switch';

export function HomeMenu({ site }: { site: DocsHeaderSite }) {
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wide = Boolean(site.sections?.length || site.links?.length);
  const hideAt = wide ? 'lg:hidden' : 'md:hidden';

  useEffect(() => setOpen(false), [pathname]);

  // A close that leaves focus somewhere the person chose does not take it back.
  const opened = useRef(false);
  useEffect(() => {
    if (open) {
      opened.current = true;
      (
        panel.current?.querySelector<HTMLElement>('a[aria-current]') ?? panel.current?.querySelector<HTMLElement>('a, button')
      )?.focus();
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape') setOpen(false);
      };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
    if (opened.current) {
      opened.current = false;
      const active = document.activeElement;
      if (!active || active === document.body || panel.current?.contains(active)) button.current?.focus();
    }
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={open ? 'Close menu' : 'Open menu'}
        aria-expanded={open}
        aria-controls={panelId}
        className={cn(iconButton, hideAt)}
        onClick={() => setOpen(!open)}
      >
        {open ? <X strokeWidth={1.75} /> : <Menu strokeWidth={1.75} />}
      </button>
      {open ? (
        // Not fixed: the header's backdrop blur is the containing block for fixed children, which would size the panel to the bar.
        <div
          id={panelId}
          ref={panel}
          className={cn(
            'absolute inset-x-0 top-[calc(100%+1px)] z-10 flex h-[calc(100dvh-3.5rem-1px)] flex-col overflow-y-auto bg-fd-background',
            hideAt,
          )}
          onClick={(event) => {
            if ((event.target as Element).closest('a')) setOpen(false);
          }}
        >
          {site.sections?.length ? <SectionList sections={site.sections} className="p-4 pb-2" /> : null}
          <div className="mt-auto flex items-center gap-1 border-t p-4 pt-2">
            {site.links?.map((link) => (
              <IconLink key={link.label} label={link.label} href={link.href}>
                {link.icon}
              </IconLink>
            ))}
            <ThemeSwitch className="ms-auto md:hidden" />
          </div>
        </div>
      ) : null}
    </>
  );
}
