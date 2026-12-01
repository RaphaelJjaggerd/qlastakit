// Runs in each test file: tables are emptied between tests.
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";
import { afterAll, beforeEach } from "vitest";
import { testUrl } from "./urls";

const sql = postgres(testUrl, { max: 1, onnotice: () => {} });

beforeEach(async () => {
  const tables = await sql<{ tablename: string }[]>`
    select tablename from pg_tables
    where schemaname = 'public' and tablename <> 'schema_migrations'`;
  if (tables.length > 0) {
    const list = tables.map((t) => `"${t.tablename.replaceAll('"', '""')}"`).join(", ");
    await sql.unsafe(`truncate ${list} restart identity cascade`);
  }
  // Jobs outlive the app that queued them. A job left by an earlier test or file would be
  // taken by the next worker on that queue and counted by its test (2.11).
  const [jobs] = await sql<{ name: string | null }[]>`select to_regclass('pgboss.job') as name`;
  if (jobs?.name) await sql`delete from pgboss.job`;
  // The console adapter's mails are never removed, and findConsoleEmail reads every file on
  // each poll (about 50 ms at 450 files, growing with each run). Start each test with none (2.10a).
  const dir = process.env.EMAIL_CONSOLE_DIR ?? ".emails";
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    if (name.endsWith(".html")) await rm(join(dir, name), { force: true });
  }
});

afterAll(async () => {
  await sql.end();
});
