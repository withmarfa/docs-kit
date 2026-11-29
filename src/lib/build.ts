import { execSync } from 'node:child_process';
import { trimTrailingSlashes } from './canonical';

/**
 * The commit a bundle was built from, so that "is this change live?" is a
 * fetch rather than a reading of the prose.
 *
 * The publish workflow sets `env` to the same expression it checks out, so the
 * stamp cannot disagree with what was deployed. Deliberately not `GITHUB_SHA`:
 * on a `workflow_run` event that is the default branch head rather than the
 * commit the triggering run passed on, so a re-run of an older run would have
 * deployed old content while stamping current main.
 *
 * The dirty suffix is the other half. A hand-deploy from a modified tree would
 * otherwise stamp a commit whose tree does not contain the code being served.
 *
 * Without git there is no answer: `unknown` never compares equal to a real
 * commit, so a checker reports a problem rather than being quietly satisfied.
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
 * The PostHog project key a bundle was built with, read from the environment
 * variable `env` names. A PostHog project key is write-only and ships inside the
 * browser bundle of every site that uses one, so hiding it would be theater;
 * what matters is that it is not committed.
 *
 * **An empty key is a working state, not a fault.** A site is meant to be cloned
 * and built by people who are not its owners, and a hardcoded key would put
 * their traffic in the owners' project. With none, the `Analytics` component
 * returns before it loads anything.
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

/**
 * The `define` of a site's Vite config: the commit, the build time and the
 * PostHog key, as the constants `__BUILD_COMMIT__`, `__BUILD_TIME__` and
 * `__POSTHOG_KEY__`. A `define` does not carry from one Vite config to another,
 * so a site with two build targets calls this in both.
 */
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
 * The `prerender.filter` of TanStack Start for a site whose Worker answers some
 * addresses itself. Prerender crawls links, so a docs page that links to one of
 * them would otherwise freeze it into the asset store, where it answers from a
 * file and ignores its query.
 *
 * Crawled links arrive as the href was written rather than normalized, so
 * `./version.json`, `../api/search` and `/api/docs/topics/?x=1` all have to miss
 * an exact-string comparison. The path is resolved against a dummy origin first,
 * which drops dot segments, the query and the fragment, and then compared.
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
