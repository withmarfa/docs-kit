import { DocsDescription, DocsTitle } from 'fumadocs-ui/layouts/notebook/page';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { PageActions } from './page-actions';

/** The page title at the kit's sizes: a step down on phones. */
export const pageTitleClass = 'text-[1.375rem] leading-tight tracking-[-0.01em] sm:text-[1.625rem]';

/** The page description, the lead under the title, at the kit's sizes. */
export const pageDescriptionClass = 'mb-6 text-[0.9375rem] leading-relaxed sm:text-base';

export type PageHeaderProps = {
  title: ReactNode;
  /** The lead under the title. Left out, the header has none. */
  description?: ReactNode;
  /** Drawn before the title's text, such as a page's own icon. */
  icon?: ReactNode;
  /** The page's Markdown copy. Given, the Copy Markdown button sits at the title's end. */
  markdownUrl?: string;
  /** The page's source on GitHub, for the button's "open in" menu. */
  githubUrl?: string;
  /** Added to the description's classes, such as `mb-0` when something follows it closely. */
  descriptionClassName?: string;
  /** Drawn under the description, such as a line of metadata. */
  children?: ReactNode;
};

/**
 * The top of a docs page: the title with the Copy Markdown button on its row,
 * then the description across the full width as a lead. Render it first inside
 * Fumadocs' `DocsPage`. A site that draws its own header uses `pageTitleClass`
 * and `pageDescriptionClass` with Fumadocs' `DocsTitle` and `DocsDescription`.
 */
export function PageHeader({
  title,
  description,
  icon,
  markdownUrl,
  githubUrl,
  descriptionClassName,
  children,
}: PageHeaderProps) {
  return (
    <>
      <div className="flex flex-row flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <DocsTitle className={cn(pageTitleClass, 'min-w-[min(100%,12rem)] flex-1')}>
          {icon}
          {title}
        </DocsTitle>
        {markdownUrl ? (
          <div className="flex flex-row gap-2 items-center shrink-0">
            <PageActions markdownUrl={markdownUrl} githubUrl={githubUrl} />
          </div>
        ) : null}
      </div>
      {description ? (
        <DocsDescription className={cn(pageDescriptionClass, descriptionClassName)}>{description}</DocsDescription>
      ) : null}
      {children}
    </>
  );
}
