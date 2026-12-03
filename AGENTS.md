# docs-kit

`@withmarfa/docs-kit`, the shared look and plumbing of WithMarfa's documentation sites: the Fumadocs layout, MDX components, styles, `llms.txt` and Markdown copies, search, the sitemap and the Cloudflare Worker stages. docs.marfa.so and InkKit's docs both consume it, so a breaking change needs a version bump and both sites updated.

## Instruction files

- `README.md` is the reader's guide: how a site installs the kit and wires each file. Keep it true to a working site.
- Each `AGENTS.md` has a `CLAUDE.md` symlink beside it. Edit the `AGENTS.md`, never the link.

## Conventions

- American English in code, comments, commits and docs. Public prose follows the Google developer documentation style guide.
- TypeScript and ESM, on Node 22 or later, with pnpm and the committed lockfile.
- Conventional Commits with a scope, such as `feat(search):` or `fix(styles):`. Work reaches `main` only through a pull request, one logical change each.
- Make worktrees in `.claude/worktrees/` (`git worktree add .claude/worktrees/<name> -b <branch> origin/main`). Remove the worktree and its branch once the work is merged.
- This repository is public. Commit no internal hostname, private IP address, personal path, key or token.
- CI holds a run that Dependabot starts on a pull request: its jobs are skipped, so no `Full CI` is reported and the required check blocks the merge. To run it, use `gh pr ready --undo <n> && gh pr ready <n>`, or push to the branch. A new job that a pull request can start needs the same condition.
- Comments follow [Comments](#comments).
- The kit sends nothing about itself. `Analytics` loads PostHog only when a site passes it a key, and the SDK stays in its own chunk, never in a site's entry chunk.
- Classes and custom properties are prefixed `docs-kit-` and `--docs-kit-`, so they never meet a site's own.

## Layout

- `src/index.ts`: the client entry. React components and small helpers.
- `src/server.ts`: the server entry. Search, Markdown copies, `llms.txt`, the sitemap and the Worker stages. It imports no React.
- `src/mdx.ts`: the MDX components and the component map. It is a client entry, so it reaches no build-time code.
- `src/config.ts`: the build-time options for `source.config.ts` (code highlighting, the Markdown copy, table labels). Only Node imports it.
- `src/vite.ts` and `src/page-limits.ts`: build-time helpers and the page-limits check.
- `src/components/` and `src/lib/`: the code behind the entries. A test sits beside the file it tests.
- A client entry (`index.ts`, `mdx.ts`) never reaches `fumadocs-core/mdx-plugins` or a `node:` import: a site's dev server loads modules one by one and the page fails to hydrate. `src/entries.test.ts` builds the entries and checks. Put build-time code in `config.ts`.
- `styles.css`: the design tokens and Fumadocs overrides. A `.prose` rule that reaches into the body keeps the plugin's `not-prose` guard (`src/styles.test.ts` checks). It scans `dist/` for Tailwind classes, so build before you test a site against it.
- `scripts/`: the pack check, the pull request description check and the comment check.
- `dist/`: the build, never committed.

## Comments

The code is the source of truth. Code that reads well matters more than explanation around it. A comment says only what the code cannot, and when in doubt, it goes.

A comment stays for these four reasons only, each in as few lines as it needs:

1. **A constraint from outside:** Fumadocs, Vite, React, TanStack Start, Cloudflare Workers or wrangler, Orama, PostHog, MDX or remark, or a browser. Check the claim for the version in `pnpm-lock.yaml` before you write it (the package source, its docs or a quick test), and name the version or link the source. A claim that cannot be settled cheaply is not written, unless it guards working code. Then one line says what not to replace that code with, and the claim goes to an issue.
2. **A trap the code cannot carry:** an ordering, a race, a guard, a fallback, or why a CI job or step is shaped as it is, that a competent agent reading only the code would "fix" and break. Try a name, a type, an assertion or a test first. In tests, this includes why a wait or a fixed clock is needed, and the witness of a test that asserts absence.
3. **TSDoc on the exports of the entries** (`index.ts`, `server.ts`, `mdx.ts`, `config.ts`, `vite.ts`, `page-limits.ts`): what a site needs, as a one-line summary, then a refusal or a non-obvious condition. Not how the kit does it. Internal items get no doc comment; a trap there is a plain `//` line.
4. **A comment a tool requires,** such as a lint or `@ts-expect-error` reason, a `@vitest-environment` line or a license header.

Everything else has a better home, and one fact lives in one place:

| What                                                      | Where                                          |
| --------------------------------------------------------- | ---------------------------------------------- |
| What the code does                                        | The code: names, types and structure           |
| What must stay true                                       | A type, an assertion or a test                 |
| What a site needs to wire                                 | The entry's doc comments and the `README.md`   |
| Why it was built, and what is left to do                  | The issue                                      |
| How a change was made, and a reviewer's question answered | The pull request and its commits               |
| A convention or trap across the repository                | This file                                      |

So never: narration or restating, history ("previously", "no longer", "used to"), our issue numbers, people, `TODO` or `FIXME` (file an issue), a paragraph where one line does, or text repeated between a type and its members.

`scripts/check-comments.mjs`, run by the `build` job in `ci.yml`, fails a change whose added whole-line comments carry one of our issue or pull request numbers, `TODO` or `FIXME`, "previously" or "used to be", or that leave a TSDoc paragraph of more than four prose lines. Lists, tags and code blocks do not count as paragraphs. `dist/`, Markdown and agent files are not checked, and `scripts/check-comments.test.mjs` pins the rules. A pattern cannot catch everything this section bans, so review holds the rest.

## Commands

```bash
pnpm install
pnpm types:check   # tsc --noEmit
pnpm test          # vitest
pnpm build         # tsdown, to dist/ with declarations
pnpm pack:check    # packs the package and reads the tarball
node --test scripts/check-comments.test.mjs   # the comment check's rules
```

- A change a site will notice runs against a site before it is merged: pack the kit (`pnpm pack`) and add the tarball to the site with `pnpm add file:<path>`. Never commit a `file:` dependency in a site.
- A new export is added to the entry that fits it, and its type goes with it. The declarations are bundled, so check that `dist/*.d.ts` imports a type a site also has (such as `mdx/types`) and does not copy it.

## Release

Push a tag `v<version>` that matches `package.json`. The release workflow builds and tests the package, attaches its tarball to a GitHub release and publishes it to npm through trusted publishing (environment `npm`; no token). A prerelease goes out under the `latest` tag while npm has no stable version, and under `alpha` after that, so `latest` never names an older prerelease. A rerun of the publish job skips a version npm already has. Use the smallest version increment that describes compatibility; a version with a hyphen is a prerelease.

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
