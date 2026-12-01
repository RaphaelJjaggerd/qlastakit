// Untranslated-string check (card 2.1a, AGENTS.md "visible text is a message key"): in
// apps/web/src, visible text is never a literal. Reported forms, in .tsx files (tests, `src/dev`
// and routeTree.gen.ts are skipped):
//   - JSX text with a letter in it (`<p>Hello</p>`, also `{"Hello"}` as a child);
//   - a string literal in a `title`, `placeholder`, `aria-label`, `alt` or `label` attribute
//     (`alt=""` has no letter and is allowed).
// Entities (`&nbsp;`) and punctuation-only text are not text. Read the file as a TS syntax
// tree, so a form split over lines is still seen.
// Exits 1 and lists every hit.
//   node scripts/check-i18n.mjs            check the web app, then the fixtures
//   node scripts/check-i18n.mjs <files..>  check these files (probes), read as TSX
// Fixtures: scripts/fixtures/i18n/banned.txt holds one banned JSX statement per line (each
// ending in `;`) and every line must be reported; allowed.txt must pass.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const ATTRS = new Set(["title", "placeholder", "aria-label", "alt", "label"]);
const hasLetter = (text) => /\p{L}/u.test(text.replace(/&[#\w]+;/g, ""));
const isStringLiteral = (n) => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);

// Every hit in one file, as "file:line: what".
function scanFile(file) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const hits = [];
  const add = (node, what) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    hits.push(`${file.replaceAll("\\", "/")}:${line}: ${what}`);
  };
  const visit = (node) => {
    if (ts.isJsxText(node) && hasLetter(node.text)) {
      add(node, `JSX text "${node.text.trim().slice(0, 40)}"`);
    } else if (
      ts.isJsxExpression(node) &&
      node.expression &&
      isStringLiteral(node.expression) &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent)) &&
      hasLetter(node.expression.text)
    ) {
      add(node, `string literal child "${node.expression.text.slice(0, 40)}"`);
    } else if (ts.isJsxAttribute(node) && ATTRS.has(node.name.getText(source))) {
      const init = node.initializer;
      const value = init && ts.isJsxExpression(init) ? init.expression : init;
      if (value && isStringLiteral(value) && hasLetter(value.text)) {
        add(node, `${node.name.getText(source)}="${value.text.slice(0, 40)}"`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return hits;
}

const SKIP_NAMES = new Set(["node_modules", "routeTree.gen.ts", "dev"]);
const TEST = /\.(?:test|spec)\.[cm]?[tj]sx?$/;

function* webFiles(path) {
  if (statSync(path).isFile()) {
    if (path.endsWith(".tsx") && !TEST.test(path)) yield path;
    return;
  }
  for (const name of readdirSync(path)) {
    if (SKIP_NAMES.has(name)) continue;
    yield* webFiles(join(path, name));
  }
}

function fail(title, lines) {
  console.log(title);
  console.log(lines.join("\n"));
  process.exit(1);
}

if (process.argv.length > 2) {
  const hits = process.argv.slice(2).flatMap(scanFile);
  if (hits.length > 0) fail("i18n: FAILED", hits);
  console.log("i18n: clean");
  process.exit(0);
}

const hits = [...webFiles("apps/web/src")].flatMap(scanFile);
if (hits.length > 0) {
  fail("i18n: FAILED, visible text must be a message key (apps/web/src/messages/en.json):", hits);
}

// Self-test: every banned fixture line is reported, no allowed one is.
const dir = "scripts/fixtures/i18n";
const problems = [];
const banned = `${dir}/banned.txt`;
const hit = new Set(scanFile(banned).map((h) => Number(h.split(":")[1])));
readFileSync(banned, "utf8")
  .split("\n")
  .forEach((line, i) => {
    if (line.trim() && !hit.has(i + 1))
      problems.push(`${banned}:${i + 1}: not caught: ${line.trim()}`);
  });
for (const h of scanFile(`${dir}/allowed.txt`)) problems.push(`wrongly flagged: ${h}`);
if (problems.length > 0) fail("i18n: FAILED, the check's own fixtures:", problems);

console.log("i18n: no untranslated string in the web app");
