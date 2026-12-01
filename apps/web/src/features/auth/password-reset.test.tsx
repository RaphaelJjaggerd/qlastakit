// The reset screens on the real Better Auth client; only the network is replaced.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { expect, test, vi } from "vitest";
import { getRouter } from "../../router";
import { sessionFor } from "../../test-session";

vi.mock("@qlastakit/api-client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  configureApi: () => {},
}));

const json = (status: number, body: unknown): typeof globalThis.fetch => {
  return async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
};

async function open(path: string, other: typeof globalThis.fetch) {
  const router = getRouter(sessionFor(null, other));
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  return router;
}

test("asking for a reset link sends the request and shows the neutral notice", async () => {
  const seen: string[] = [];
  const answer: typeof globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    seen.push(`${req.method} ${new URL(req.url).pathname}`);
    return json(200, { status: true })(input, init);
  };
  await open("/forgot-password", answer);
  await userEvent.type(await screen.findByLabelText("Email"), "a@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
  expect(await screen.findByRole("status")).toHaveTextContent("If that address has an account");
  expect(seen).toContain("POST /api/auth/request-password-reset");
});

test("a reset link with a token sets the new password and goes to sign-in with a notice", async () => {
  const bodies: unknown[] = [];
  const answer: typeof globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    if (req.method === "POST" && new URL(req.url).pathname === "/api/auth/reset-password") {
      bodies.push(await req.json());
    }
    return json(200, { status: true })(input, init);
  };
  const router = await open("/reset-password?token=abc", answer);
  await userEvent.type(await screen.findByLabelText("New password"), "a long new passphrase");
  await userEvent.click(screen.getByRole("button", { name: "Change password" }));
  expect(
    await screen.findByText("Your password is changed. Sign in with the new one."),
  ).toBeTruthy();
  expect(bodies).toEqual([{ token: "abc", newPassword: "a long new passphrase" }]);
  expect(
    await screen.findByText("Your password is changed. Sign in with the new one."),
  ).toBeTruthy();
  expect(router.state.location.pathname).toBe("/sign-in");
});

test("an expired token shows the invalid-link message from its code", async () => {
  await open(
    "/reset-password?token=old",
    json(400, { code: "INVALID_TOKEN", message: "never shown" }),
  );
  await userEvent.type(await screen.findByLabelText("New password"), "a long new passphrase");
  await userEvent.click(screen.getByRole("button", { name: "Change password" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "That reset link is invalid or has expired.",
  );
});

test("a link the API refused (error in the query) offers a new request, not a form", async () => {
  await open("/reset-password?error=INVALID_TOKEN", json(500, {}));
  expect(await screen.findByRole("alert")).toHaveTextContent("That reset link is invalid");
  expect(screen.queryByLabelText("New password")).toBeNull();
  expect(screen.getByRole("link", { name: "Reset your password" })).toHaveAttribute(
    "href",
    "/forgot-password",
  );
});
