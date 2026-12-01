// Every env key the code reads is listed in .env.example. Why: `testEnv()` overrides only
// listed keys, so an unlisted key leaks from a developer's root .env into tests and the
// smoke bundle (card 2.10 found ORGANIZATION_LIMIT by hand).
// Rule: each key declared in the zod schema of services/api/src/env.ts (`NAME: z...`), and
// each `VITE_` name in a non-test file under apps/web/src, must appear as `NAME=` in
// .env.example. Exits 1 and lists every missing key.
//   node scripts/check-env-example.mjs   check the repo, then the fixtures
// Fixtures: scripts/fixtures/env-example/example.env is the example file; banned.txt reads a
// key it does not list (must report `PROBE_KEY`); allowed.txt reads only listed keys.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const SCHEMA_KEY = /^\s+([A-Z][A-Z0-9_]*):\s*z\b/gm;
const VITE_KEY = /\bVITE_[A-Z0-9_]*[A-Z0-9]\b/g;

const listed = (example) =>
  new Set([...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]));

// Keys read by `schemaSource` (env.ts shape) or `webSources` that `example` does not list.
function missing(example, schemaSource, webSources) {
  const have = listed(example);
  const wanted = new Set([...schemaSource.matchAll(SCHEMA_KEY)].map((m) => m[1]));
  for (const src of webSources) for (const m of src.matchAll(VITE_KEY)) wanted.add(m[0]);
  return [...wanted].filter((k) => !have.has(k)).sort((a, b) => a.localeCompare(b));
}

function webFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...webFiles(p));
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.|\.spec\./.test(e.name)) out.push(p);
  }
  return out;
}

const read = (f) => readFileSync(f, "utf8");

const bad = missing(
  read(".env.example"),
  read("services/api/src/env.ts"),
  webFiles("apps/web/src").map(read),
);
if (bad.length > 0) {
  console.log("env-example: FAILED, keys the code reads but .env.example does not list:");
  console.log(bad.join("\n"));
  process.exit(1);
}

// Self-test.
const dir = "scripts/fixtures/env-example";
const example = read(`${dir}/example.env`);
const problems = [];
const caught = missing(example, read(`${dir}/banned.txt`), []);
if (caught.join() !== "PROBE_KEY")
  problems.push(`banned.txt: expected "PROBE_KEY", got "${caught.join()}"`);
const wrong = missing(example, read(`${dir}/allowed.txt`), []);
if (wrong.length > 0) problems.push(`allowed.txt: wrongly flagged ${wrong.join(", ")}`);
const viteCaught = missing(example, "", ["const a = import.meta.env.VITE_PROBE_WEB;"]);
if (viteCaught.join() !== "VITE_PROBE_WEB")
  problems.push(`VITE_ name: expected "VITE_PROBE_WEB", got "${viteCaught.join()}"`);
if (problems.length > 0) {
  console.log("env-example: FAILED, the check's own fixtures:");
  console.log(problems.join("\n"));
  process.exit(1);
}

console.log("env-example: every env key the code reads is in .env.example");
