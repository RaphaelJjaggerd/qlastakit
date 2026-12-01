// One icon set (PRD 3.5, card 2.1a): Tabler only; any other icon dependency fails.
// Rule: any package.json key containing "icon", plus the shadcn icon libraries (lucide,
// phosphor, remix) and the other known sets (feather, fontawesome), except
// `@tabler/icons-react`. Reads tracked and not-yet-added package.json files, so a new
// package is checked before its first commit.
// Exits 1 and lists every hit.
//   node scripts/check-icons.mjs            check the repo, then the fixtures
//   node scripts/check-icons.mjs <files..>  check these files (probes)
// Fixtures: scripts/fixtures/icons/banned.txt holds one banned line per line and every line
// must be reported; allowed.txt must pass.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const ICON_KEY = /"[^"]*(icon|lucide|phosphor|remix|feather|fontawesome)[^"]*"\s*:/i;
const ALLOWED = '"@tabler/icons-react"';

const isBanned = (line) => ICON_KEY.test(line) && !line.includes(ALLOWED);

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
  if (hits.length > 0) fail("icons: FAILED", hits);
  console.log("icons: clean");
  process.exit(0);
}

const manifests = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "*package.json"],
  { encoding: "utf8" },
)
  .split("\n")
  .filter(Boolean);
const hits = scan(manifests);
if (hits.length > 0) {
  fail("icons: FAILED, a second icon dependency (only @tabler/icons-react is allowed):", hits);
}

// Self-test: every banned fixture line is reported, no allowed one is.
const dir = "scripts/fixtures/icons";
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
if (problems.length > 0) fail("icons: FAILED, the check's own fixtures:", problems);

console.log("icons: one icon set");
