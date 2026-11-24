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

async function open(path: "/sign-in" | "/sign-up", other: typeof globalThis.fetch) {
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

test("a duplicate address shows the user-exists message on sign-up", async () => {
  await open("/sign-up", failing(422, "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"));
  await submit(
    { Name: "Dup", Email: "a@example.com", Password: "correct horse" },
    "Create account",
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "An account with that email already exists.",
  );
});

test("a short password shows the password-length message", async () => {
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
