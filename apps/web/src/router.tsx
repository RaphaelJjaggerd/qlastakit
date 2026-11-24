import { configureApi } from "@qlastakit/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { serverApiUrl } from "./api-url";
import { createWebAuthClient } from "./auth-client";
import { routeTree } from "./routeTree.gen";
import { createAuthSession, type SessionSource } from "./session";
import { RouteError } from "./shell/access-denied";

configureApi(typeof window === "undefined" ? serverApiUrl() : "/api");

export function getRouter(sessionSource: SessionSource = createAuthSession(createWebAuthClient())) {
  const queryClient = new QueryClient();
  return createRouter({
    routeTree,
    context: { sessionSource },
    defaultErrorComponent: RouteError,
    scrollRestoration: true,
    Wrap: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
