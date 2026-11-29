import { HomeLayout } from 'fumadocs-ui/layouts/home';
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import type { ComponentProps, FC } from 'react';
import { ErrorPage } from './error-page';

/** The layout an error page sits in: the site's base options and its header. */
export type ErrorLayout = {
  layout: BaseLayoutProps;
  header: FC<ComponentProps<'header'>>;
};

type NotFoundProps = ErrorLayout & Partial<Pick<ComponentProps<typeof ErrorPage>, 'title' | 'message' | 'primaryHref' | 'primaryLabel' | 'secondaryHref' | 'secondaryLabel'>>;

// The site's bar over a short message, in place of Fumadocs' default page,
// whose header placed its controls differently from every other page.
export function NotFound({
  layout,
  header,
  title = 'Page not found',
  message = "There's no page at this address. It may have moved, so start from the home page.",
  primaryHref = '/',
  primaryLabel = 'Go to the home page',
  secondaryHref,
  secondaryLabel,
}: NotFoundProps) {
  return (
    <HomeLayout {...layout} slots={{ ...layout.slots, header }}>
      <ErrorPage
        title={title}
        message={message}
        primaryHref={primaryHref}
        primaryLabel={primaryLabel}
        secondaryHref={secondaryHref}
        secondaryLabel={secondaryLabel}
      />
    </HomeLayout>
  );
}
