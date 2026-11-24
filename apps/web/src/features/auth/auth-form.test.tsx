// Each Better Auth failure code shows its own message from the message files. The real Better
// Auth client runs; only the network is replaced by a fetch that answers with the error.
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

test("a bad verification token lands on sign-in with an invalid-link notice", async () => {
  await open("/sign-in?error=invalid_token", failing(500, "UNUSED"));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "That link is invalid or has expired.",
  );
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
