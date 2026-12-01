// The web app has no axios and no zustand (PRD 3.4, card 2.4c): the generated client and
// TanStack Query fetch, the router and the Better Auth session hold the state. Rule: in
// apps/web, a package.json that names either package, or a source file that imports it
// (quoted `axios`, `zustand` or `zustand/...`).
// Exits 1 and lists every hit.
//   node scripts/check-web-deps.mjs            check the web app, then the fixtures
//   node scripts/check-web-deps.mjs <files..>  check these files (probes)
// Fixtures: scripts/fixtures/web-deps/banned.txt holds one banned line per line and every
// line must be reported; allowed.txt must pass.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const BANNED = /["'](axios|zustand)(\/[^"']*)?["']/;
const isBanned = (line) => BANNED.test(line);

// Every hit in `files`, as "file:line: text".
function scan(files) {
  const hits = [];
  for (const file of files) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (isBanned(line)) hits.push(`${file}:${i + 1}: ${line.trim()}`);
      });
  }
  return hits;
}

function fail(title, lines) {
  console.log(title);
  console.log(lines.join("\n"));
  process.exit(1);
}

if (process.argv.length > 2) {
  const hits = scan(process.argv.slice(2));
  if (hits.length > 0) fail("web-deps: FAILED", hits);
  console.log("web-deps: clean");
  process.exit(0);
}

// Tracked and not-yet-added files, so a new file is checked before its first commit.
const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "apps/web"],
  { encoding: "utf8" },
)
  .split("\n")
  .filter((f) => /(^|\/)package\.json$|\.(ts|tsx|mts|js|jsx|mjs)$/.test(f));
const hits = scan(files);
if (hits.length > 0) fail("web-deps: FAILED, axios or zustand in the web app:", hits);

// Self-test: every banned fixture line is reported, no allowed one is.
const dir = "scripts/fixtures/web-deps";
const problems = [];
const banned = `${dir}/banned.txt`;
const hit = new Set(scan([banned]).map((h) => Number(h.split(":")[1])));
readFileSync(banned, "utf8")
  .split("\n")
  .forEach((line, i) => {
    if (line.trim() && !hit.has(i + 1))
      problems.push(`${banned}:${i + 1}: not caught: ${line.trim()}`);
  });
for (const h of scan([`${dir}/allowed.txt`])) problems.push(`wrongly flagged: ${h}`);
if (problems.length > 0) fail("web-deps: FAILED, the check's own fixtures:", problems);

console.log("web-deps: no axios or zustand");
