// Each Better Auth failure code shows its own message from the message files. The real Better
// Auth client runs; only the network is replaced by a fetch that answers with the error.
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, expect, test, vi } from "vitest";
import { getRouter } from "../../router";
import { sessionFor } from "../../test-session";

vi.mock("@qlastakit/api-client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  configureApi: () => {},
}));

// A test that fails mid-way must not leave fetch stubbed for the next one.
afterEach(() => vi.unstubAllGlobals());

const failing =
  (status: number, code: string): typeof globalThis.fetch =>
  async () =>
    new Response(JSON.stringify({ code, message: "server text, never shown" }), {
      status,
      headers: { "content-type": "application/json" },
    });

async function open(path: string, other: typeof globalThis.fetch) {
  const router = getRouter(sessionFor(null, other));
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
}

async function submit(fields: Record<string, string>, button: string) {
  for (const [label, value] of Object.entries(fields)) {
    await userEvent.type(await screen.findByLabelText(label), value);
  }
  await userEvent.click(screen.getByRole("button", { name: button }));
}

test("a wrong password shows the invalid-credentials message", async () => {
  await open("/sign-in", failing(401, "INVALID_EMAIL_OR_PASSWORD"));
  await submit({ Email: "a@example.com", Password: "correct horse" }, "Sign in");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "That email and password do not match.",
  );
});

test("an unverified address shows the confirm-your-email message on sign-in", async () => {
  await open("/sign-in", failing(403, "EMAIL_NOT_VERIFIED"));
  await submit({ Email: "a@example.com", Password: "correct horse" }, "Sign in");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Confirm your email address first. We have sent you a new link.",
  );
});

test("a successful sign-up shows check-your-email and does not sign the user in", async () => {
  // Better Auth answers a verification-required sign-up with no session and no token.
  const created = (async () =>
    new Response(JSON.stringify({ token: null, user: { id: "u1" } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as typeof globalThis.fetch;
  await open("/sign-up", created);
  await submit(
    { Name: "New", Email: "a@example.com", Password: "correct horse" },
    "Create account",
  );
  expect(await screen.findByText("Check your email")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("We sent a link to confirm your address.");
});

test("the verified link lands on sign-in with a confirmation", async () => {
  await open("/sign-in?verified=1", failing(500, "UNUSED"));
  expect(await screen.findByRole("status")).toHaveTextContent("Your email address is confirmed.");
});

// The verify-email route redirects to `/sign-in?verified=1&error=<CODE>` with Better Auth's
// upper-case keys (auth.api.test.ts asserts `INVALID_TOKEN` exactly; the others are read from
// better-auth's email-verification.mjs `redirectOnError` calls).
test.each(["INVALID_TOKEN", "TOKEN_EXPIRED", "USER_NOT_FOUND", "INVALID_USER"])(
  "a verification link that failed with %s lands on sign-in with an invalid-link notice",
  async (code) => {
    await open(`/sign-in?verified=1&error=${code}`, failing(500, "UNUSED"));
    const notice = await screen.findByRole("status");
    expect(notice).toHaveTextContent("That link is invalid or has expired.");
    expect(notice).not.toHaveTextContent("Your email address is confirmed");
  },
);

test("an unlinked Google account lands on sign-in with the verify-or-reset notice", async () => {
  await open("/sign-in?error=account_not_linked", failing(500, "UNUSED"));
  const notice = await screen.findByRole("status");
  expect(notice).toHaveTextContent("not confirmed");
  expect(notice).toHaveTextContent("reset the password");
  expect(notice).not.toHaveTextContent("invalid or has expired");
});

test("a Google sign-in that did not finish says so, not that a link expired", async () => {
  await open("/sign-in?error=access_denied", failing(500, "UNUSED"));
  const notice = await screen.findByRole("status");
  expect(notice).toHaveTextContent("Sign-in did not finish");
  expect(notice).not.toHaveTextContent("invalid or has expired");
});

// The deploy's public config comes through the generated client, which uses the global fetch.
async function stubConfig(googleSignIn: boolean) {
  // A relative base URL cannot build a Request in Node, so the real client gets an absolute one.
  const api =
    await vi.importActual<typeof import("@qlastakit/api-client")>("@qlastakit/api-client");
  api.configureApi("http://localhost/api");
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
    new Request(input, init).url.endsWith("/api/config")
      ? new Response(JSON.stringify({ googleSignIn }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      : real(input, init),
  );
}

test("the Google button is shown only when the deploy has Google on", async () => {
  await stubConfig(false);
  await open("/sign-in", failing(500, "UNUSED"));
  await screen.findByRole("button", { name: "Sign in" });
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  cleanup();
  vi.unstubAllGlobals();

  await stubConfig(true);
  await open("/sign-in", failing(500, "UNUSED"));
  expect(await screen.findByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
});

test("the Google button starts Google sign-in and returns failures to the sign-in screen", async () => {
  await stubConfig(true);
  const seen: { path: string; body: Record<string, unknown> }[] = [];
  const social = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    seen.push({ path: new URL(request.url).pathname, body: await request.json() });
    return new Response(JSON.stringify({ url: "https://accounts.example/auth", redirect: false }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof globalThis.fetch;
  await open("/sign-in", social);
  await userEvent.click(await screen.findByRole("button", { name: "Continue with Google" }));
  await vi.waitFor(() => expect(seen).toHaveLength(1));
  expect(seen[0]?.path).toMatch(/\/sign-in\/social$/);
  expect(seen[0]?.body).toMatchObject({
    provider: "google",
    callbackURL: "/",
    errorCallbackURL: "/sign-in",
  });
});

test("a Google start from an invitation returns failures to sign-in with the invite kept", async () => {
  await stubConfig(true);
  const bodies: Record<string, unknown>[] = [];
  const social = (async (input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push((await new Request(input, init).json()) as Record<string, unknown>);
    return new Response(JSON.stringify({ url: "https://accounts.example/auth", redirect: false }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof globalThis.fetch;
  await open("/sign-in?invite=inv1&email=a%40example.com", social);
  await userEvent.click(await screen.findByRole("button", { name: "Continue with Google" }));
  await vi.waitFor(() => expect(bodies).toHaveLength(1));
  expect(bodies[0]).toMatchObject({
    callbackURL: "/accept-invitation/inv1?email=a%40example.com",
    errorCallbackURL: "/sign-in?invite=inv1&email=a%40example.com",
  });
});

test("a short-password rejection shows the password-length message", async () => {
  await open("/sign-up", failing(400, "PASSWORD_TOO_SHORT"));
  await submit({ Name: "Sho", Email: "a@example.com", Password: "longenough" }, "Create account");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The password must be at least 8 characters.",
  );
});

test("an unknown code shows the generic message, not the server's text", async () => {
  await open("/sign-in", failing(500, "SOMETHING_NEW"));
  await submit({ Email: "a@example.com", Password: "correct horse" }, "Sign in");
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Something went wrong. Try again in a moment.");
  expect(alert).not.toHaveTextContent("server text");
});
