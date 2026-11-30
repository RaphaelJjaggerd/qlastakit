// The members screen shows role controls for other members only: none on the owner's row and
// none on the signed-in user's own row (leaving an org is not in v1, PRD 2.3).
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { MemberSummary, SessionSource } from "@/session";
import "@/i18n";
import { MembersList } from "./members-list";

const row = (id: string, name: string, roles: MemberSummary["roles"], self = false) => ({
  id,
  name,
  email: `${id}@example.com`,
  roles,
  self,
});

const sessionSource = {
  organizations: async () => ({ orgs: [{ id: "o1", name: "Org" }], activeId: "o1" }),
  members: async () => [
    row("m1", "Olive", ["owner"]),
    row("m2", "Adam", ["admin"], true),
    row("m3", "Mia", ["member"]),
  ],
} as unknown as SessionSource;

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ options: { context: { sessionSource } } }),
}));

test("offers role and remove buttons for another member, not for the owner or yourself", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MembersList />
    </QueryClientProvider>,
  );
  await screen.findByText("Mia");
  expect(screen.getByRole("button", { name: "Make Mia an admin" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Remove Mia" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Olive/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /Adam/ })).toBeNull();
});
