/**
 * Checks the package as it will be published: what `pnpm pack` puts in the
 * tarball, that every path `exports` names is in it, and that the built code
 * imports only what `package.json` declares. Run it after `pnpm build`.
 */
import { execFileSync } from "node:child_process";
import { builtinModules } from "node:module";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Pkg = {
  exports: Record<string, string | { types?: string; default?: string }>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as Pkg;
const problems: string[] = [];

const dir = mkdtempSync(join(tmpdir(), "docs-kit-pack-"));
try {
  execFileSync("pnpm", ["pack", "--pack-destination", dir], { stdio: "pipe" });
  const tarball = readdirSync(dir).find((name) => name.endsWith(".tgz"));
  if (!tarball) throw new Error("pnpm pack wrote no tarball");
  const entries = execFileSync("tar", ["-tzf", join(dir, tarball)], { encoding: "utf8" })
    .split("\n")
    .filter((line) => line !== "" && !line.endsWith("/"))
    .map((line) => line.replace(/^package\//, ""));
  const have = new Set(entries);

  // Only the build, the stylesheet and the package's own files ship.
  const allowed = /^(dist\/|package\.json$|README\.md$|LICENSE$|styles\.css$)/;
  for (const entry of entries) {
    if (!allowed.test(entry)) problems.push(`The tarball holds ${entry}, which does not ship.`);
  }
  for (const required of ["package.json", "README.md", "LICENSE", "styles.css"]) {
    if (!have.has(required)) problems.push(`The tarball has no ${required}.`);
  }

  // Every file `exports` names is in the tarball.
  for (const [subpath, target] of Object.entries(pkg.exports)) {
    const files = typeof target === "string" ? [target] : Object.values(target);
    for (const file of files) {
      if (!have.has(file.replace(/^\.\//, ""))) problems.push(`"${subpath}" names ${file}, which is not in the tarball.`);
    }
  }

  // The built code imports only what the package declares, or Node.
  const declared = new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.peerDependencies ?? {})]);
  const builtins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
  const packageOf = (specifier: string) =>
    specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0];
  for (const entry of entries.filter((name) => /^dist\/.*\.js$/.test(name))) {
    const code = execFileSync("tar", ["-xzOf", join(dir, tarball), `package/${entry}`], { encoding: "utf8" });
    // Comments show example imports, which are not the package's own.
    const source = code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const match of source.matchAll(/\bfrom\s+["']([^"']+)["'];|\bimport\(\s*["']([^"']+)["']\s*\)|^import\s+["']([^"']+)["'];/gm)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      if (specifier.startsWith(".") || builtins.has(specifier)) continue;
      if (!declared.has(packageOf(specifier))) problems.push(`${entry} imports ${specifier}, which package.json does not declare.`);
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`::error title=Package::${problem}`);
  process.exit(1);
}
console.log("The package holds what it should and imports only what it declares.");
