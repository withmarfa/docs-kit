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
  // The message is for whoever is debugging, and the console is where they
  // will look. It does not belong in the response body.
  if (typeof console !== 'undefined') console.error(error);
  // And to error tracking, which is the half nobody is watching.
  reportError(error);

  return (
    <HomeLayout {...layout} slots={{ ...layout.slots, header }}>
      <ErrorPage message={message} primaryHref={primaryHref} primaryLabel={primaryLabel} />
    </HomeLayout>
  );
}
