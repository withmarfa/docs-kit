import { useEffect } from 'react';
import { posthogOptions, setClient, siteProperties, type AnalyticsSite } from '../lib/analytics';

/**
 * Loads PostHog in its own chunk after hydration, never in the entry chunk: a slow fetch or a parse error must not become the page's problem.
 * Renders nothing.
 */

// Module scope: React runs effects twice in development and `init` is not idempotent.

let started = false;

/** `posthogKey` is the project's public key. Without one nothing loads. `site` is sent on every event. */
export function Analytics({ site, posthogKey }: { site: AnalyticsSite; posthogKey?: string }) {
  useEffect(() => {
    if (!posthogKey || started) return;
    started = true;

    import('posthog-js')
      .then(({ default: posthog }) => {
        posthog.init(posthogKey, posthogOptions());
        posthog.register(siteProperties(site));
        setClient(posthog);
      })
      .catch(() => {
        // Silent: a failed load must not become an error of its own.
        started = false;
      });
  }, [site, posthogKey]);

  return null;
}
