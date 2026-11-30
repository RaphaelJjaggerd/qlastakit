import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import { testUrl } from "./services/api/test/urls.ts";

// The smoke test starts the API and the built web app (`vite build`, then `vite preview`,
// so the preview proxy applies) itself on their own ports, against the test database. The only pre-step,
// creating and migrating that database, is e2e/global-setup.mts.
// The servers boot from .env.example alone (PRD 2.2); real env vars already set still win.
process.loadEnvFile(".env.example");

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
      command: "pnpm --filter @qlastakit/api start",
      url: `${apiUrl}/health`,
      // The browser's origin is the web server, so Better Auth must trust it.
      env: {
        API_PORT,
        DATABASE_URL: testUrl,
        BETTER_AUTH_URL: `http://localhost:${WEB_PORT}`,
        // Pinned, not inherited: the API also reads the developer's root .env, which may
        // select a real email provider. The smoke run must never send real mail.
        EMAIL_ADAPTER: "console",
        EMAIL_CONSOLE_DIR: process.env.EMAIL_CONSOLE_DIR!,
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // The production build, served by `vite preview`; not the dev server.
      command: `pnpm --filter @qlastakit/web exec vite build && pnpm --filter @qlastakit/web exec vite preview --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      env: { API_PORT, API_INTERNAL_URL: apiUrl },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
