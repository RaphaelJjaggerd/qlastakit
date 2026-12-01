// @vitest-environment node
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveConfig } from "vite";
import { loadRootEnv, rootEnvDir, viteEnvDir } from "../root-env";

// Mode-specific root env file: loadEnv reads `.env.<mode>` from the root. Not a real
// mode, so it never touches the developer's own .env.
const mode = "rootenvtest";
const file = join(rootEnvDir, `.env.${mode}`);

describe("web server-side API base URL from the root env file", () => {
  let saved: string | undefined;

  beforeEach(() => {
    saved = process.env.API_INTERNAL_URL;
    delete process.env.API_INTERNAL_URL;
  });

  afterEach(() => {
    if (existsSync(file)) rmSync(file);
    if (saved === undefined) delete process.env.API_INTERNAL_URL;
    else process.env.API_INTERNAL_URL = saved;
  });

  it("resolves the root from this file, whatever the cwd", () => {
    expect(existsSync(join(rootEnvDir, "pnpm-workspace.yaml"))).toBe(true);
  });

  it("copies API_INTERNAL_URL from the root file into process.env", () => {
    writeFileSync(
      file,
      "API_INTERNAL_URL=http://root-file.example/api\nROOT_ENV_TEST_KEY=from-file\n",
    );
    const env = loadRootEnv(mode);
    expect(process.env.API_INTERNAL_URL).toBe("http://root-file.example/api");
    expect(env.ROOT_ENV_TEST_KEY).toBe("from-file");
  });

  it("lets a real env var win over the file", () => {
    writeFileSync(file, "API_INTERNAL_URL=http://root-file.example/api\n");
    process.env.API_INTERNAL_URL = "http://real.example/api";
    loadRootEnv(mode);
    expect(process.env.API_INTERNAL_URL).toBe("http://real.example/api");
  });

  // Vite's own env loading (`vite build`, `vite preview`) reads the root files through
  // `envDir`, not through loadRootEnv, so it is checked on its own.
  it("Vite reads the root env file by default and none when NO_ROOT_ENV is set", async () => {
    writeFileSync(file, "VITE_ROOT_ENV_TEST=from-root-file\n");
    const load = async () =>
      (await resolveConfig({ configFile: false, mode, envDir: viteEnvDir() }, "build")).env;
    expect((await load()).VITE_ROOT_ENV_TEST).toBe("from-root-file");
    process.env.NO_ROOT_ENV = "1";
    try {
      expect((await load()).VITE_ROOT_ENV_TEST).toBeUndefined();
    } finally {
      delete process.env.NO_ROOT_ENV;
    }
  });

  it("reads nothing from the root file when NO_ROOT_ENV is set", () => {
    writeFileSync(file, "API_INTERNAL_URL=http://root-file.example/api\nROOT_ENV_TEST_KEY=x\n");
    process.env.NO_ROOT_ENV = "1";
    try {
      const env = loadRootEnv(mode);
      expect(process.env.API_INTERNAL_URL).toBeUndefined();
      expect(env.ROOT_ENV_TEST_KEY).toBeUndefined();
    } finally {
      delete process.env.NO_ROOT_ENV;
    }
  });
});
