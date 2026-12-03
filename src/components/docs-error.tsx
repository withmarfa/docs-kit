import { HomeLayout } from 'fumadocs-ui/layouts/home';
import type { ErrorComponentProps } from '@tanstack/react-router';
import { reportError } from '../lib/analytics';
import { ErrorPage } from './error-page';
import type { ErrorLayout } from './not-found';

export function DocsError({
  error,
  layout,
  header,
  message = 'This page could not be loaded. It is usually temporary, so trying again in a moment is worth doing before anything else.',
  primaryHref = '/',
  primaryLabel = 'Try again',
}: ErrorComponentProps &
  ErrorLayout & {
    message?: string;
    primaryHref?: string;
    primaryLabel?: string;
  }) {
  if (typeof console !== 'undefined') console.error(error);
  reportError(error);

  return (
    <HomeLayout {...layout} slots={{ ...layout.slots, header }}>
      <ErrorPage message={message} primaryHref={primaryHref} primaryLabel={primaryLabel} />
    </HomeLayout>
  );
}
