import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

// The repo root, resolved from this file so it does not depend on the process cwd.
export const rootEnvDir = fileURLToPath(new URL("../../", import.meta.url));

// The dir Vite reads `.env*` files from: the root, or none (`false`) when NO_ROOT_ENV is set,
// so a build or preview run by the smoke test gets nothing from a developer's root files.
export function viteEnvDir(): string | false {
  return process.env.NO_ROOT_ENV ? false : rootEnvDir;
}

// Reads the root env file for `mode`. Vite only exposes VITE_ vars, and TanStack Start
// loads .env from apps/web, not the root, so server-side code reads API_INTERNAL_URL from
// process.env: copy it there. A real env var wins.
export function loadRootEnv(mode: string): Record<string, string> {
  // The smoke run sets this: it gets its env from the caller, never from the root file.
  if (process.env.NO_ROOT_ENV) return { ...process.env } as Record<string, string>;
  const env = loadEnv(mode, rootEnvDir, "");
  if (env.API_INTERNAL_URL) process.env.API_INTERNAL_URL ??= env.API_INTERNAL_URL;
  return env;
}
