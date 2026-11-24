import { expect, test } from "@playwright/test";

// The whole kit in a browser: web app, Vite /api proxy, API, Postgres. A unique address per
// run, since the test database is not truncated by the smoke run.
test("signs up, signs in and creates a note", async ({ page }) => {
  const stamp = Date.now();
  const email = `smoke-${stamp}@example.com`;
  const password = "correct horse battery staple";
  const title = `smoke ${stamp}`;

  // No session: the protected home page sends us to sign-in.
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in$/);

  // The pages are server-rendered; a click before hydration would submit the form natively.
  await page.getByRole("link", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/sign-up$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Name").fill("Smoke Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  // Sign-up signs the new user in and lands on the notes page.
  await expect(page).toHaveURL(/\/$/);

  // Sign out, then sign in with the same credentials.
  await page.getByRole("button", { name: "Smoke Tester" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.waitForLoadState("networkidle");
  await page.getByPlaceholder("New note").fill(title);
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toBeVisible();
});
