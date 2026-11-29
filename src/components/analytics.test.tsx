// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const posthog = vi.hoisted(() => ({ init: vi.fn(), register: vi.fn(), captureException: vi.fn() }));
const loaded = vi.hoisted(() => ({ count: 0 }));

vi.mock('posthog-js', () => {
  loaded.count += 1;
  return { default: posthog };
});

// The component keeps "started" in module state, so each case takes a fresh copy.
async function mount(props: { site: string; posthogKey?: string }) {
  const { Analytics } = await import('./analytics');
  const container = document.createElement('div');
  const root = createRoot(container);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => {
    root.render(createElement(Analytics, props));
  });
  // The SDK arrives by a dynamic import, after the first render.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return { container, unmount: () => act(() => root.unmount()) };
}

describe('Analytics', () => {
  beforeEach(() => {
    vi.resetModules();
    posthog.init.mockClear();
    posthog.register.mockClear();
    loaded.count = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads nothing and reports nowhere when the site has no key', async () => {
    const { container, unmount } = await mount({ site: 'docs' });
    expect(container.innerHTML).toBe('');
    expect(loaded.count).toBe(0);
    expect(posthog.init).not.toHaveBeenCalled();
    await unmount();
  });

  it('treats an empty key as no key', async () => {
    await (await mount({ site: 'docs', posthogKey: '' })).unmount();
    expect(loaded.count).toBe(0);
    expect(posthog.init).not.toHaveBeenCalled();
  });

  it('starts PostHog once with the key, cookieless, and tags every event with the site', async () => {
    const first = await mount({ site: 'docs', posthogKey: 'phc_test' });
    expect(posthog.init).toHaveBeenCalledTimes(1);
    expect(posthog.init.mock.calls[0][0]).toBe('phc_test');
    expect(posthog.init.mock.calls[0][1]).toMatchObject({ cookieless_mode: 'always', persistence: 'memory' });
    expect(posthog.register).toHaveBeenCalledWith({ site: 'docs' });
    expect(first.container.innerHTML).toBe('');
    // A second mount, as React's development double effect does, starts nothing more.
    const second = await mount({ site: 'docs', posthogKey: 'phc_test' });
    expect(posthog.init).toHaveBeenCalledTimes(1);
    await first.unmount();
    await second.unmount();
  });
});
