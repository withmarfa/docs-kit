import type { PostHog, PostHogConfig } from 'posthog-js';

/**
 * What a site sends to PostHog, and what it deliberately does not.
 *
 * Nothing here may import `posthog-js` as a value: that pulls the SDK (about 79 kB) into the chunk of every error component. `Analytics` loads it by dynamic import after hydration.
 */

/** The name the site gives `Analytics`. */
export type AnalyticsSite = string;

// EU Cloud. `ui_host` is where links back into PostHog resolve.

const API_HOST = 'https://eu.i.posthog.com';

/** The ingestion host, for a Worker's own events, which use no SDK. */
export const POSTHOG_API_HOST = API_HOST;
const UI_HOST = 'https://eu.posthog.com';

// Pins the SDK's dated behavior bundle so upgrading the package cannot quietly change what is captured.

const DEFAULTS = '2026-08-30' as const;

/** The browser options. Each is a decision: PostHog's free allowances are shared by the whole organization, and a site only asks which pages are read and what is failing. */
export function posthogOptions(): Partial<PostHogConfig> {
  return {
    api_host: API_HOST,
    ui_host: UI_HOST,
    defaults: DEFAULTS,

    // Off: an event for every click, input and form submission is several times the volume of the pageviews.
    autocapture: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    capture_performance: false,

    disable_session_recording: true,
    disable_surveys: true,
    disable_web_experiments: true,
    advanced_disable_feature_flags: true,

    // A client-side navigation is a read only if history changes are captured.
    capture_pageview: 'history_change',
    capture_pageleave: true,

    // Explicit, because unset defers to a setting in the PostHog project. Console errors stay off.
    capture_exceptions: {
      capture_unhandled_errors: true,
      capture_unhandled_rejections: true,
      capture_console_errors: false,
    },

    // Not the `identified_only` default: under cookieless mode the SDK sends an initial `$set`, which created person profiles in the project.
    person_profiles: 'never',

    // The project must enable cookieless mode too, or events arrive and are dropped.
    cookieless_mode: 'always',
    persistence: 'memory',
  };
}

/** Registered on every event the site sends. Unlike `$host`, it survives a hostname change. */
export function siteProperties(site: AnalyticsSite): Record<string, string> {
  return { site };
}

// Null on the server, before the dynamic import resolves, and for good when the build had no key.

let client: PostHog | null = null;

// Errors from before the SDK loaded: one that breaks the first render happens before the SDK arrives. Bounded, because a loop would fill it.

const pending: unknown[] = [];
const PENDING_LIMIT = 10;

export function setClient(loaded: PostHog): void {
  client = loaded;
  for (const error of pending.splice(0)) send(loaded, error);
}

function send(to: PostHog, error: unknown): void {
  try {
    to.captureException(error);
  } catch {
    // Reporting a failure must not become one.
  }
}

/** Reports an error a route already caught, which the SDK's unhandled-error hooks never see. Queued until the SDK loads, and discarded on the server. */
export function reportError(error: unknown): void {
  if (client) {
    send(client, error);
    return;
  }

  // A module-level queue in a Worker outlives the request that filled it.
  if (typeof window === 'undefined') return;

  if (pending.length < PENDING_LIMIT) pending.push(error);
}
