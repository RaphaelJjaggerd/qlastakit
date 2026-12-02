import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import { testEnv, testUrl } from "./services/api/test/urls.ts";

// The smoke test starts the API and the built web app (`vite build`, then `vite preview`,
// so the preview proxy applies) itself on their own ports, against the test database.
// The only pre-step, creating and migrating that database, is e2e/global-setup.mts.
// The servers boot from .env.example alone (PRD 2.2). Its values override what the shell
// holds (mise loads the root .env into it), except the database choice. The API runs
// `serve`, which passes no env file; the web server gets NO_ROOT_ENV, which stops our
// loader and Vite's `envDir` from reading root files. Card 2.10.
Object.assign(process.env, testEnv());

// Where the API's console email adapter saves mail; the smoke test reads the verification
// link from it. Set here so the API server and the test agree on one absolute path.
process.env.EMAIL_CONSOLE_DIR = resolve("services/api/.emails");

const API_PORT = "8799";
const WEB_PORT = "3100";
const apiUrl = `http://localhost:${API_PORT}/api`;

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.spec.mts",
  globalSetup: "./e2e/global-setup.mts",
  reporter: "list",
  use: { baseURL: `http://localhost:${WEB_PORT}` },
  webServer: [
    {
      command: "pnpm --filter @qlastakit/api serve",
      url: `${apiUrl}/health`,
      // The browser's origin is the web server, so Better Auth must trust it.
      env: {
        API_PORT,
        DATABASE_URL: testUrl,
        BETTER_AUTH_URL: `http://localhost:${WEB_PORT}`,
        EMAIL_CONSOLE_DIR: process.env.EMAIL_CONSOLE_DIR!,
        // Card 3.4: SMOKE_STORAGE=s3 runs the upload spec against the local container
        // (`STORAGE_ADAPTER=s3` in `.env` or the shell for `pnpm storage:init`, and
        // `pnpm db:up`); otherwise the fake adapter.
        ...(process.env.SMOKE_STORAGE === "s3" ? { STORAGE_ADAPTER: "s3" } : {}),
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // The production build, served by `vite preview`; not the dev server.
      command: `pnpm --filter @qlastakit/web exec vite build && pnpm --filter @qlastakit/web exec vite preview --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      // NODE_ENV=production so the build is the one a deploy ships (no dev-only code).
      env: { API_PORT, API_INTERNAL_URL: apiUrl, NO_ROOT_ENV: "1", NODE_ENV: "production" },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
