import { HomeLayout } from 'fumadocs-ui/layouts/home';
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import type { ComponentProps, FC } from 'react';
import { ErrorPage } from './error-page';

export type ErrorLayout = {
  layout: BaseLayoutProps;
  header: FC<ComponentProps<'header'>>;
};

type NotFoundProps = ErrorLayout & Partial<Pick<ComponentProps<typeof ErrorPage>, 'title' | 'message' | 'primaryHref' | 'primaryLabel' | 'secondaryHref' | 'secondaryLabel'>>;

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
