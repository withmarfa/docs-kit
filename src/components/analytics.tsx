import { useEffect } from 'react';
import { posthogOptions, setClient, siteProperties, type AnalyticsSite } from '../lib/analytics';

/**
 * Loads PostHog, after the page is already up.
 *
 * **The deferral is the design, not an optimization.** A static import would
 * put the SDK in the entry chunk, on the critical path, where a slow fetch or
 * a parse error becomes the page's problem. The SDK is fetched in its own
 * chunk once the document has rendered and hydrated. If PostHog is unreachable
 * the import rejects, it is caught, and nothing about the page changes.
 *
 * Renders nothing, ever, on either side of hydration.
 */

/**
 * Module scope rather than component state, because React runs effects twice
 * in development and `init` is not idempotent.
 */
let started = false;

/**
 * `posthogKey` is the project's public key, which the site's build supplies.
 * Without one nothing loads and nothing is reported: a fork builds that way.
 * `site` is sent on every event, so one PostHog project can tell sites apart.
 */
export function Analytics({ site, posthogKey }: { site: AnalyticsSite; posthogKey?: string }) {
  useEffect(() => {
    // No key, no analytics, no complaint.
    if (!posthogKey || started) return;
    started = true;

    import('posthog-js')
      .then(({ default: posthog }) => {
        posthog.init(posthogKey, posthogOptions());
        posthog.register(siteProperties(site));
        setClient(posthog);
      })
      .catch(() => {
        // Deliberately silent. Analytics failing to load is not something to
        // tell a reader about, and it must not become an error of its own.
        started = false;
      });
  }, [site, posthogKey]);

  return null;
}
