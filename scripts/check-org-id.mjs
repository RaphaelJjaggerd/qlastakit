// Every product table has an org id (PRD 2.3, 3.1). Rule: across db/migrations, each table
// that is created must get an `organization_id` column, in its `create table` or in a later
// `alter table ... add column organization_id`. Better Auth's own tables and the auth
// counters are exempt (list below); a new exempt table is a decision, so it is named here.
// Exits 1 and lists every table without one.
//   node scripts/check-org-id.mjs            check the migrations, then the fixtures
//   node scripts/check-org-id.mjs <files..>  check these .sql files together (probes)
// Fixtures: scripts/fixtures/org-id/banned.sql must report its table `orphans`;
// allowed.sql must pass.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const EXEMPT = new Set([
  "schema_migrations",
  // Better Auth core and organization plugin (PRD 2.3: its own tables are exempt).
  "user",
  "session",
  "account",
  "verification",
  "organization",
  "member",
  "invitation",
  "rate_limit",
  // Auth email caps (PRD 2.3): counters keyed by address and IP, not product data.
  "auth_email_send",
  // AI chat daily cap (PRD 2.4): a counter per user and day, not org data.
  "ai_usage",
]);

const ident = String.raw`"?([A-Za-z_][\w]*)"?`;
const CREATE = new RegExp(
  String.raw`^create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?${ident}\s*\(([\s\S]*)\)$`,
  "i",
);
const ALTER = new RegExp(
  String.raw`^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?${ident}\s+([\s\S]*)$`,
  "i",
);
const ORG_COLUMN = /(^|[\s,])add\s+column\s+(if\s+not\s+exists\s+)?"?organization_id"?\s/i;
const ORG_IN_CREATE = /(^|[\s,(])"?organization_id"?\s+\w/i;

// Tables created in `sql` that never get an organization_id, in `sql`'s statement order.
function orphans(sql) {
  const statements = sql
    .replace(/--[^\n]*/g, "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  const created = new Map();
  for (const s of statements) {
    const c = CREATE.exec(s);
    if (c) created.set(c[1].toLowerCase(), ORG_IN_CREATE.test(c[2]));
    const a = ALTER.exec(s);
    if (a && ORG_COLUMN.test(` ${a[2]}`) && created.has(a[1].toLowerCase())) {
      created.set(a[1].toLowerCase(), true);
    }
  }
  return [...created].filter(([name, has]) => !has && !EXEMPT.has(name)).map(([name]) => name);
}

const read = (files) => files.map((f) => readFileSync(f, "utf8")).join(";\n");

if (process.argv.length > 2) {
  const bad = orphans(read(process.argv.slice(2)));
  if (bad.length > 0) {
    console.log(`org-id: FAILED, no organization_id on: ${bad.join(", ")}`);
    process.exit(1);
  }
  console.log("org-id: clean");
  process.exit(0);
}

const migrations = readdirSync("db/migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => `db/migrations/${f}`);
const bad = orphans(read(migrations));
if (bad.length > 0) {
  console.log("org-id: FAILED, product tables without an organization_id (PRD 2.3):");
  console.log(bad.join("\n"));
  process.exit(1);
}

// Self-test.
const dir = "scripts/fixtures/org-id";
const problems = [];
const caught = orphans(read([`${dir}/banned.sql`]));
if (caught.join() !== "orphans")
  problems.push(`banned.sql: expected "orphans", got "${caught.join()}"`);
const wrong = orphans(read([`${dir}/allowed.sql`]));
if (wrong.length > 0) problems.push(`allowed.sql: wrongly flagged ${wrong.join(", ")}`);
if (problems.length > 0) {
  console.log("org-id: FAILED, the check's own fixtures:");
  console.log(problems.join("\n"));
  process.exit(1);
}

console.log("org-id: every product table has an organization_id");
