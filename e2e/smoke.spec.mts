import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// The link in the console email saved for `email` (the adapter writes a `to:` header comment).
async function verificationLink(email: string): Promise<string> {
  const dir = process.env.EMAIL_CONSOLE_DIR!;
  const end = Date.now() + 15_000;
  while (Date.now() < end) {
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      const html = await readFile(join(dir, name), "utf8");
      const href = html.startsWith(`<!-- to: ${email} -->`) && /href="([^"]+)"/.exec(html)?.[1];
      if (href) return href.replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no email arrived for ${email}`);
}

// The whole kit in a browser: web app, Vite /api proxy, API, Postgres. A unique address per
// run, since the test database is not truncated by the smoke run.
test("signs up, signs in and creates a note", async ({ page }) => {
  const stamp = Date.now();
  const email = `smoke-${stamp}@example.com`;
  const password = "correct horse battery staple";
  const title = `smoke ${stamp}`;

  // Any console.error or uncaught page error fails the run, so a new one cannot slip in.
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(err.message));
  // `page.on("console")` misses errors logged by a document that is being navigated away
  // (an aborted fetch). Record them in sessionStorage, which outlives the navigation.
  await page.addInitScript(() => {
    const original = console.error;
    console.error = (...args: unknown[]) => {
      const seen = JSON.parse(sessionStorage.getItem("smoke:errors") ?? "[]") as string[];
      seen.push(args.map(String).join(" "));
      sessionStorage.setItem("smoke:errors", JSON.stringify(seen));
      original.apply(console, args);
    };
  });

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
  // Sign-up opens no session: the address must be verified first (PRD 2.3).
  await expect(page.getByText("Check your email")).toBeVisible();

  // Follow the verification link from the console email, then land on sign-in.
  await page.goto(await verificationLink(email));
  await expect(page).toHaveURL(/\/sign-in\?verified=1$/);
  await expect(page.getByText("Your email address is confirmed.")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);

  // Sign out, then sign in with the same credentials.
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Smoke Tester", exact: true }).click();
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

  // A new user starts in the personal org (named after the user), creates a second, switches
  // back and forth, and renames the second (PRD 2.3).
  const org = `Org ${stamp}`;
  const renamed = `Renamed ${stamp}`;
  await expect(page.getByRole("button", { name: "Organization: Smoke Tester" })).toBeVisible();
  await page.getByRole("button", { name: "Organization: Smoke Tester" }).click();
  await page.getByRole("menuitem", { name: "Create organization" }).click();
  await expect(page).toHaveURL(/\/organizations\/new$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Name").fill(org);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: `Organization: ${org}` })).toBeVisible();

  await page.getByRole("button", { name: `Organization: ${org}` }).click();
  await page.getByRole("menuitem", { name: "Smoke Tester" }).click();
  await expect(page.getByRole("button", { name: "Organization: Smoke Tester" })).toBeVisible();
  await page.getByRole("button", { name: "Organization: Smoke Tester" }).click();
  await page.getByRole("menuitem", { name: org }).click();
  await expect(page.getByRole("button", { name: `Organization: ${org}` })).toBeVisible();

  await page.getByRole("link", { name: "Organization", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/organization$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Name").fill(renamed);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByRole("button", { name: `Organization: ${renamed}` })).toBeVisible();

  const stored = await page.evaluate(
    () => JSON.parse(sessionStorage.getItem("smoke:errors") ?? "[]") as string[],
  );
  expect([...consoleErrors, ...stored]).toEqual([]);
});
