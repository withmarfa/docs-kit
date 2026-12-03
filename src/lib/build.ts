import { execSync } from 'node:child_process';
import { trimTrailingSlashes } from './canonical';

/**
 * The commit a bundle was built from, read from the variable `env` names, with a dirty suffix for a modified tree. Without git it is `unknown`, which never equals a real commit.
 * The publish workflow sets `env` to the expression it checks out, not `GITHUB_SHA`: on a `workflow_run` event that is the default branch head, so a re-run of an older run would stamp current main on old content.
 */
export function buildCommit({ env = 'BUILD_COMMIT' }: { env?: string } = {}): string {
  const set = process.env[env];
  if (set) return set;
  try {
    const head = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
    const dirty = execSync('git status --porcelain', { encoding: 'utf8' }).trim();
    return dirty ? `${head}-dirty` : head;
  } catch {
    return 'unknown';
  }
}

/**
 * The PostHog project key a bundle was built with, read from the variable `env` names. It is write-only and ships in the browser bundle, so the point is not to commit it.
 * An empty key is a working state: a clone built by someone else must not report to the owners' project, and `Analytics` loads nothing.
 */
export function posthogKey({ env = 'POSTHOG_KEY' }: { env?: string } = {}): string {
  return process.env[env] ?? '';
}

export interface BuildDefinesOptions {
  /** The environment variable that holds the commit. Defaults to `BUILD_COMMIT`. */
  commitEnv?: string;
  /** The environment variable that holds the PostHog key. Defaults to `POSTHOG_KEY`. */
  posthogKeyEnv?: string;
}

/** The `define` of a site's Vite config: `__BUILD_COMMIT__`, `__BUILD_TIME__` and `__POSTHOG_KEY__`. A `define` does not carry between Vite configs, so a site with two build targets calls this in both. */
export function buildDefines(options: BuildDefinesOptions = {}): Record<string, string> {
  return {
    __BUILD_COMMIT__: JSON.stringify(buildCommit({ env: options.commitEnv })),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __POSTHOG_KEY__: JSON.stringify(posthogKey({ env: options.posthogKeyEnv })),
  };
}

export interface PrerenderFilterOptions {
  /** Files that must stay Worker routes, by their last path segment, such as `version.json`. */
  files?: string[];
  /** A path, and everything under it, that must stay Worker routes, such as `/api`. */
  trees?: string[];
  /** Paths that must stay Worker routes, with or without a trailing slash, such as `/mcp`. */
  paths?: string[];
}

/**
 * The `prerender.filter` of TanStack Start for a site whose Worker answers some addresses itself: prerender would otherwise freeze a linked one into the asset store, where it ignores its query.
 * A crawled link arrives as written (`./version.json`, `/api/docs/topics/?x=1`), so the path is resolved against a dummy origin before it is compared.
 */
export function prerenderFilter({ files = [], trees = [], paths = [] }: PrerenderFilterOptions = {}) {
  return (page: { path: string }): boolean => {
    let path: string;
    try {
      path = new URL(page.path, 'http://prerender.invalid/').pathname;
    } catch {
      return true;
    }
    if (files.includes(path.replace(/^.*\//, ''))) return false;
    if (trees.some((tree) => path === tree || path.startsWith(`${tree}/`))) return false;
    const bare = trimTrailingSlashes(path);
    return !paths.some((stay) => bare === stay);
  };
}
