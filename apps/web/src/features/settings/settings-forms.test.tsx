// The settings forms call the session source and show Better Auth's error by code.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { SessionSource } from "@/session";
import "@/i18n";
import { ProfileForm } from "./profile-form";
import { SecurityForm } from "./security-form";

const invalidate = vi.fn(async () => {});
const updateName = vi.fn(async (_name: string): Promise<string | null> => null);
const changePassword = vi.fn(async (_c: string, _n: string): Promise<string | null> => null);
const sessionSource = { updateName, changePassword } as unknown as SessionSource;

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate, options: { context: { sessionSource } } }),
}));

test("the profile form saves the trimmed name and shows the email read-only", async () => {
  render(<ProfileForm user={{ name: "Ada", email: "ada@example.com" }} />);
  const email = screen.getByLabelText("Email") as HTMLInputElement;
  expect(email.value).toBe("ada@example.com");
  expect(email.readOnly).toBe(true);
  const name = screen.getByLabelText("Name");
  await userEvent.clear(name);
  await userEvent.type(name, "  Ada L  ");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByRole("status");
  expect(updateName).toHaveBeenCalledWith("Ada L");
  expect(invalidate).toHaveBeenCalled();
});

test("the security form sends both passwords and says when the current one is wrong", async () => {
  changePassword.mockResolvedValueOnce("INVALID_PASSWORD");
  render(<SecurityForm />);
  await userEvent.type(screen.getByLabelText("Current password"), "old-password");
  await userEvent.type(screen.getByLabelText("New password"), "new-password-1");
  await userEvent.click(screen.getByRole("button", { name: "Change password" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("not right"));
  expect(changePassword).toHaveBeenCalledWith("old-password", "new-password-1");
  expect(screen.queryByRole("status")).toBeNull();
});
