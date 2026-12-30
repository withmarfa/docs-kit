# docs-kit

`@withmarfa/docs-kit`, the shared look and plumbing of WithMarfa's documentation sites: the Fumadocs layout, MDX components, styles, `llms.txt` and Markdown copies, search, the sitemap and the Cloudflare Worker stages. docs.marfa.so and InkKit's docs both build on it, so a breaking change needs a version bump and both sites updated.

`README.md` is the reader's guide: how a site installs the kit and wires each file. Keep it true to a working site.

## Conventions

- American English in code, comments, commits and docs. Public prose follows the Google developer documentation style guide.
- Use pnpm with the committed lockfile. A site needs Node 22.15 or later, which `fumadocs-mdx` sets; the kit's own tests need 22.22.2 or later, or 24.15 or later on Node 24, because of jsdom.
- Conventional Commits with a scope, such as `feat(search):` or `fix(styles):`.
- Work reaches `main` only through a pull request, one logical change each.
- Make worktrees in `.claude/worktrees/` (`git worktree add .claude/worktrees/<name> -b <branch> origin/main`). Remove the worktree and its branch once the work is merged.
- **This repository is public.** Commit no internal hostname, private IP address, personal path, key or token.
- `CLAUDE.md` is a symlink to this file. Edit this file.

## Code

- **The entries** are the files directly under `src/`, one for each path in `exports`. A new export goes in the entry that fits it, and its type goes with it.
- **A client entry (`index.ts`, `mdx.ts`) never reaches `fumadocs-core/mdx-plugins` or a `node:` import.** A site's dev server loads modules one by one, and such an import stops the page from hydrating. Put build-time code in `config.ts`.
- **The server entry (`server.ts`) imports no React.**
- **The kit sends nothing about itself.** `Analytics` loads PostHog only when a site passes it a key, and the SDK stays in its own chunk, never in a site's entry chunk.
- Prefix classes with `docs-kit-` and custom properties with `--docs-kit-`, so they never meet a site's own.
- A `.prose` rule in `styles.css` that reaches into the body keeps the plugin's `not-prose` guard.
- **The focus ring shows only after Tab, never after a click.** `PointerFocus` sets `data-input` to `keyboard` on Tab alone, and one rule in `styles.css` draws the ring. Add no focus style to a component. If its box clips the ring, add its selector to the inset list there.
- **The declarations are bundled.** After adding an export, check that `dist/*.d.ts` imports a type a site also has, such as `mdx/types`, and doesn't copy it.

## Commands

```bash
pnpm install
pnpm types:check   # tsc --noEmit
pnpm test          # vitest
pnpm exec vitest run src/lib/search.test.ts   # one test file
pnpm build         # tsdown, to dist/ with declarations
pnpm pack:check    # packs the package and reads the tarball; build first
node --test scripts/check-comments.test.mjs   # the comment check's rules
```

**Try a change that a site will notice in a site before it is merged.** Run `pnpm build`, because `styles.css` scans `dist/` for Tailwind classes, then `pnpm pack`, and add the tarball to the site with `pnpm add file:<path>`. Never commit a `file:` dependency in a site.

## Pull requests and CI

- **Required checks:** `Full CI` and `Pull request description`. On a draft, `Full CI` is named `Draft CI`, so the pull request can't merge until it is marked ready and CI runs again.
- **A pull request description** has the headings Summary, Changes, Testing, Notes for reviewers and Checklist, with the first three filled and every checklist box ticked.
- **A run that Dependabot starts on a pull request is held:** its jobs are skipped, so the required check blocks the merge. To run it, use `gh pr ready --undo <n> && gh pr ready <n>`, or push to the branch. A new job that a pull request can start needs the same condition.

## Release

1. Set the version in `package.json` through a pull request. Use the smallest increment that describes compatibility. A version with a hyphen is a prerelease.
2. Push a tag `v<version>` that matches it. The release workflow tests the package, attaches its tarball to a GitHub release and publishes it to npm through trusted publishing (environment `npm`, no token).

- **A prerelease goes out as `latest`** while npm has no stable version, and as `alpha` after that, so `latest` never names an older prerelease.
- A rerun of the publish job skips a version npm already has.

## Comments

A comment says only what the code cannot, and when in doubt, it goes. It stays for these four reasons only, in as few lines as it needs:

1. **A constraint from outside,** such as Fumadocs, Vite, React, Cloudflare Workers, Orama, PostHog or a browser. Check the claim for the version in `pnpm-lock.yaml` first, and name the version or link the source. Don't write a claim that can't be settled cheaply, unless it guards working code: then one line says what not to replace that code with, and the claim goes to an issue.
2. **A trap the code cannot carry:** an ordering, a race, a guard, a fallback, or why a CI job or step is shaped as it is, that a competent agent reading only the code would "fix" and break. Try a name, a type, an assertion or a test first. In tests, this includes why a wait or a fixed clock is needed, and the witness of a test that asserts absence.
3. **TSDoc on the exports of the entries:** what a site needs, as a one-line summary, then a refusal or a non-obvious condition. Not how the kit does it. Internal items get no doc comment; a trap there is a plain `//` line.
4. **A comment a tool requires,** such as a lint or `@ts-expect-error` reason, a `@vitest-environment` line or a license header.

Never write narration, history ("previously", "no longer", "used to"), our issue or pull request numbers, people, `TODO` or `FIXME`, a paragraph where one line does, or text repeated between a type and its members. Why something was built and what is left to do go in the issue. How a change was made, and the answer to a reviewer, go in the pull request.

`scripts/check-comments.mjs` catches some of this in CI, and review holds the rest.

## Code Review Rules

Report only a problem you can show: name the file, input or site, and what goes wrong. Leave formatting, and what CI catches, to CI.

- **Breaking change unmarked.** Flag a change to an export's name, signature, a class name, a custom property or a rendered structure that a site relies on, with no version bump. Safe path: bump the version and update docs.marfa.so and InkKit's docs together.
- **Site detail in the kit.** Flag a Marfa or InkKit name, address, page, section or color in `src/` or `styles.css`. Safe path: take it as an option the site passes.
- **Telemetry by default.** Flag a request, import or default that sends anything about the kit or a site before the site sets where. Safe path: load on a key the site passes, and keep the SDK out of the entry chunk.
- **Server entry pulls in the client.** Flag an import of React or a component in `src/server.ts` or what it imports. Safe path: keep the shared type in a plain module.
- **Unpacked file.** Flag a file a site needs at runtime that `files` or `exports` in `package.json` leaves out of the tarball.
- **Private detail committed.** Flag a token, key, internal hostname or personal path in a tracked file.
- **Stale instructions.** Flag a change that leaves an `AGENTS.md`, the README or a comment untrue, and fix it in the same pull request.
- **Comments.** Flag a comment that [Comments](#comments) bans, and an explanation added to answer a review: the answer belongs in the pull request. Flag a cut comment that guarded a trap or an outside constraint, or an entry's public doc that loses a refusal or condition a site needs.
