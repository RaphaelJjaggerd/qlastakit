// Tests boot from the committed .env.example alone (PRD 2.4), so its values are the
// defaults; a real DATABASE_URL in the shell still wins.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const exampleEnv = parseEnv(
  readFileSync(fileURLToPath(new URL("../../../.env.example", import.meta.url)), "utf8"),
) as Record<string, string>;

// The test database lives in the same Postgres as dev, under another name (by env).
const base = process.env.DATABASE_URL ?? exampleEnv.DATABASE_URL ?? "";
export const testDbName = process.env.TEST_DB_NAME ?? exampleEnv.TEST_DB_NAME ?? "app_test";

export const adminUrl = base;
// The env a test or smoke run gives the code under test: the .env.example values over
// whatever is inherited, so a developer's root .env (loaded by mise) cannot change
// behaviour, for example by selecting a real email provider. DATABASE_URL and TEST_DB_NAME
// are the exception: CI and local setups choose the database.
export function testEnv(inherited: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const { DATABASE_URL, TEST_DB_NAME, ...rest } = exampleEnv;
  return {
    ...(DATABASE_URL === undefined ? {} : { DATABASE_URL }),
    ...(TEST_DB_NAME === undefined ? {} : { TEST_DB_NAME }),
    ...(inherited as Record<string, string>),
    ...rest,
  };
}

export const testUrl = (() => {
  const u = new URL(base);
  u.pathname = `/${testDbName}`;
  return u.toString();
})();
