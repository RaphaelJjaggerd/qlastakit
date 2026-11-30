import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { loadRootEnv, viteEnvDir } from "./root-env";

export default defineConfig(({ mode }) => {
  const env = loadRootEnv(mode);
  // The same rule the deploy proxy uses: /api/* goes to the API, no prefix stripping.
  const api = `http://localhost:${env.API_PORT ?? 8787}`;
  return {
    envDir: viteEnvDir(),
    resolve: { tsconfigPaths: true },
    // `preview` serves the production build (the smoke run), so it needs the rule too.
    server: { proxy: { "/api": api } },
    preview: { proxy: { "/api": api } },
    plugins: [tailwindcss(), tanstackStart(), viteReact()],
  };
});
