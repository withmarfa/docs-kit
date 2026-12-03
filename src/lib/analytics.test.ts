import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { posthogOptions, siteProperties } from './analytics';
import type { PostHog } from 'posthog-js';

// These hold decisions: turning a product back on has a cost against PostHog's shared free allowance, and this makes it deliberate.

describe('what a site captures', () => {
  const options = posthogOptions();

  it('sends to the EU, where the project lives', () => {
    // A US host with an EU key fails to authenticate, so the wrong value captures nothing.
    expect(options.api_host).toBe('https://eu.i.posthog.com');
    expect(options.ui_host).toBe('https://eu.posthog.com');
  });

  it('pins the dated defaults so an SDK upgrade cannot change capture', () => {
    expect(options.defaults).toBe('2026-08-30');
  });

  it('captures page views across client-side navigation', () => {
    // Plain `true` would count only the landing.
    expect(options.capture_pageview).toBe('history_change');
    expect(options.capture_pageleave).toBe(true);
  });

  it('captures unhandled errors but not the console', () => {
    // Unset would defer to a project setting.
    expect(options.capture_exceptions).toEqual({
      capture_unhandled_errors: true,
      capture_unhandled_rejections: true,
      capture_console_errors: false,
    });
  });

  it('leaves autocapture and every heavy product off', () => {
    expect(options.autocapture).toBe(false);
    expect(options.capture_heatmaps).toBe(false);
    expect(options.capture_dead_clicks).toBe(false);
    expect(options.capture_performance).toBe(false);
    expect(options.disable_session_recording).toBe(true);
    expect(options.disable_surveys).toBe(true);
    expect(options.disable_web_experiments).toBe(true);
    expect(options.advanced_disable_feature_flags).toBe(true);
  });

  it('stores nothing in the browser, so no site needs a consent banner', () => {
    expect(options.cookieless_mode).toBe('always');
    expect(options.persistence).toBe('memory');
    // Under cookieless mode the `identified_only` default still creates person profiles, via an initial `$set`.
    expect(options.person_profiles).toBe('never');
  });
});

describe('telling sites apart', () => {
  it('registers which site an event came from', () => {
    expect(siteProperties('docs')).toEqual({ site: 'docs' });
    expect(siteProperties('status')).toEqual({ site: 'status' });
  });
});

// The queue and the client are module state, so each case takes a fresh copy of the module.

describe('errors raised before the SDK has loaded', () => {
  function stub() {
    const captured: unknown[] = [];
    const client = { captureException: (e: unknown) => captured.push(e) } as unknown as PostHog;
    return { client, captured };
  }

  // The queue is skipped on the server, and Vitest's node environment has no `window`, so one is stood up here.
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('window', {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function freshModule() {
    return import('./analytics');
  }

  it('sends what it was holding once the client arrives', async () => {
    const { reportError, setClient } = await freshModule();
    const first = new Error('during the first render');
    reportError(first);

    const { client, captured } = stub();
    setClient(client);

    expect(captured).toEqual([first]);
  });

  it('sends straight through once loaded, without queueing', async () => {
    const { reportError, setClient } = await freshModule();
    const { client, captured } = stub();
    setClient(client);

    const later = new Error('after hydration');
    reportError(later);

    expect(captured).toEqual([later]);
  });

  it('stops holding errors long before a loop could exhaust memory', async () => {
    const { reportError, setClient } = await freshModule();
    for (let i = 0; i < 50; i++) reportError(new Error(`loop ${i}`));

    const { client, captured } = stub();
    setClient(client);

    expect(captured).toHaveLength(10);
  });

  it('survives a client that throws, because reporting a failure is not one', async () => {
    const { reportError, setClient } = await freshModule();
    const client = {
      captureException: () => {
        throw new Error('capture is broken');
      },
    } as unknown as PostHog;
    setClient(client);

    expect(() => reportError(new Error('anything'))).not.toThrow();
  });
});
