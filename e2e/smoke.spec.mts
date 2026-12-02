import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

// The link in the console email saved for `email` (the adapter writes a `to:` header comment).
async function emailLink(email: string, contains = ""): Promise<string> {
  const dir = process.env.EMAIL_CONSOLE_DIR!;
  const end = Date.now() + 15_000;
  while (Date.now() < end) {
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      const html = await readFile(join(dir, name), "utf8");
      const href = html.startsWith(`<!-- to: ${email} -->`) && /href="([^"]+)"/.exec(html)?.[1];
      if (href && href.includes(contains)) return href.replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no email arrived for ${email}`);
}

// Any console.error or uncaught page error on `page` lands in `sink`. `page.on("console")`
// misses errors logged by a document that is being navigated away (an aborted fetch), so they
// are also recorded in sessionStorage, which outlives the navigation; read it with `stored`.
async function guardConsole(page: Page, sink: string[]) {
  page.on("console", (msg) => {
    if (msg.type() === "error") sink.push(msg.text());
  });
  page.on("pageerror", (err) => sink.push(err.message));
  await page.addInitScript(() => {
    const original = console.error;
    console.error = (...args: unknown[]) => {
      const seen = JSON.parse(sessionStorage.getItem("smoke:errors") ?? "[]") as string[];
      seen.push(args.map(String).join(" "));
      sessionStorage.setItem("smoke:errors", JSON.stringify(seen));
      original.apply(console, args);
    };
  });
}

const stored = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("smoke:errors") ?? "[]") as string[]);

// The whole kit in a browser: web app, Vite /api proxy, API, Postgres. A unique address per
// run, since the test database is not truncated by the smoke run.
test("signs up, signs in and creates a note", async ({ page, browser, baseURL }) => {
  const stamp = Date.now();
  const email = `smoke-${stamp}@example.com`;
  const password = "correct horse battery staple";
  const title = `smoke ${stamp}`;

  // Any console.error or uncaught page error fails the run, so a new one cannot slip in.
  const consoleErrors: string[] = [];
  await guardConsole(page, consoleErrors);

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
  await page.goto(await emailLink(email));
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

  // Invite a new address to the org; the guest follows the console link, signs up, verifies,
  // signs in (which must end on the accept page, not `/`) and accepts (PRD 2.3).
  const guest = `guest-${stamp}@example.com`;
  const invited = await page.request.post("/api/auth/organization/invite-member", {
    data: { email: guest, role: "member" },
    headers: { origin: baseURL! },
  });
  expect(invited.ok()).toBe(true);
  const guestContext = await browser.newContext({ baseURL });
  const guestPage = await guestContext.newPage();
  await guardConsole(guestPage, consoleErrors);
  await guestPage.goto(await emailLink(guest, "/accept-invitation/"));
  await expect(guestPage.getByText("You are invited")).toBeVisible();
  await guestPage.waitForLoadState("networkidle");
  await guestPage.getByRole("link", { name: "Create account" }).click();
  await expect(guestPage.getByLabel("Email")).toHaveValue(guest);
  await guestPage.waitForLoadState("networkidle");
  await guestPage.getByLabel("Name").fill("Guest Tester");
  await guestPage.getByLabel("Password").fill(password);
  await guestPage.getByRole("button", { name: "Create account" }).click();
  await expect(guestPage.getByText("Check your email")).toBeVisible();
  await guestPage.goto(await emailLink(guest, "/api/auth/verify-email"));
  await expect(guestPage).toHaveURL(/\/sign-in\?verified=1&invite=/);
  await guestPage.waitForLoadState("networkidle");
  await guestPage.getByLabel("Password").fill(password);
  await guestPage.getByRole("button", { name: "Sign in" }).click();
  await expect(guestPage).toHaveURL(/\/accept-invitation\//);
  await guestPage.waitForLoadState("networkidle");
  await guestPage.getByRole("button", { name: "Accept invitation" }).click();
  await expect(guestPage.getByRole("button", { name: `Organization: ${renamed}` })).toBeVisible();

  // The owner opens the members screen and makes the guest an admin (PRD 2.3).
  await page.getByRole("link", { name: "Members", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/members$/);
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId(`role-${guest}`)).toHaveText("Member");
  await page.getByRole("button", { name: "Make Guest Tester an admin" }).click();
  await expect(page.getByTestId(`role-${guest}`)).toHaveText("Admin");

  // A second member joins (set up through the API; the screens were covered above), then the
  // guest, now an admin, opens Members in their own browser and changes that member's role.
  const second = `second-${stamp}@example.com`;
  const origin = { origin: baseURL! };
  const secondContext = await browser.newContext({ baseURL });
  const secondInvite = await page.request.post("/api/auth/organization/invite-member", {
    data: { email: second, role: "member" },
    headers: origin,
  });
  expect(secondInvite.ok()).toBe(true);
  const secondInvitationId = ((await secondInvite.json()) as { id: string }).id;
  const signedUp = await secondContext.request.post("/api/auth/sign-up/email", {
    data: { name: "Second Tester", email: second, password },
    headers: origin,
  });
  expect(signedUp.ok()).toBe(true);
  expect(
    (await secondContext.request.get(await emailLink(second, "/api/auth/verify-email"))).ok(),
  ).toBe(true);
  const signedIn = await secondContext.request.post("/api/auth/sign-in/email", {
    data: { email: second, password },
    headers: origin,
  });
  expect(signedIn.ok()).toBe(true);
  const accepted = await secondContext.request.post("/api/auth/organization/accept-invitation", {
    data: { invitationId: secondInvitationId },
    headers: origin,
  });
  expect(accepted.ok()).toBe(true);
  await secondContext.close();

  await guestPage.reload();
  await guestPage.waitForLoadState("networkidle");
  await guestPage.getByRole("link", { name: "Members", exact: true }).click();
  await expect(guestPage).toHaveURL(/\/settings\/members$/);
  await guestPage.waitForLoadState("networkidle");
  await expect(guestPage.getByTestId(`role-${second}`)).toHaveText("Member");
  // An admin has no controls on their own row.
  await expect(guestPage.getByRole("button", { name: /^(Make|Remove) Guest Tester/ })).toHaveCount(
    0,
  );
  await guestPage.getByRole("button", { name: "Make Second Tester an admin" }).click();
  await expect(guestPage.getByTestId(`role-${second}`)).toHaveText("Admin");

  // Settings (card 3.3): the name and the password change survive a reload and a new sign-in.
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/profile$/);
  await page.waitForLoadState("networkidle");
  // Exact: the org switcher's label also contains "Name" ("Renamed ...").
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
  await expect(page.getByLabel("Email", { exact: true })).toBeDisabled();
  await page.getByLabel("Name", { exact: true }).fill("Smoke Renamed");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Smoke Renamed");

  const newPassword = "another correct horse staple";
  await page.getByRole("link", { name: "Security", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/security$/);
  await page.waitForLoadState("networkidle");
  // The wrong-password path is a unit test: a 400 here would trip the console guard.
  await page.getByLabel("Current password").fill(password);
  await page.getByLabel("New password").fill(newPassword);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your password is changed.")).toBeVisible();
  await page.getByRole("button", { name: "Smoke Renamed", exact: true }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(newPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);

  const errors = [...consoleErrors, ...(await stored(page)), ...(await stored(guestPage))];
  await guestContext.close();
  expect(errors).toEqual([]);
});

// PRD 3.2: a member removed from the org they have active is still signed in elsewhere. Their
// next request gets the coded not_a_member error; the web app sets their personal org active
// and reloads onto a working page. Both users are set up through the API (the screens were
// covered above); the removed member's own browser then does the failing request.
test("a removed member signed in elsewhere recovers onto their personal org", async ({
  browser,
  baseURL,
}) => {
  const stamp = Date.now();
  const password = "correct horse battery staple";
  const origin = { origin: baseURL! };

  async function signedIn(name: string, email: string) {
    const context = await browser.newContext({ baseURL });
    const up = await context.request.post("/api/auth/sign-up/email", {
      data: { name, email, password },
      headers: origin,
    });
    expect(up.ok()).toBe(true);
    expect((await context.request.get(await emailLink(email, "/api/auth/verify-email"))).ok()).toBe(
      true,
    );
    const inn = await context.request.post("/api/auth/sign-in/email", {
      data: { email, password },
      headers: origin,
    });
    expect(inn.ok()).toBe(true);
    return context;
  }

  const ownerEmail = `owner-${stamp}@example.com`;
  const memberEmail = `removed-${stamp}@example.com`;
  const owner = await signedIn("Owner Tester", ownerEmail);
  const member = await signedIn("Removed Tester", memberEmail);

  const created = await owner.request.post("/api/auth/organization/create", {
    data: { name: `Team ${stamp}`, slug: `team-${stamp}` },
    headers: origin,
  });
  expect(created.ok()).toBe(true);
  const invite = await owner.request.post("/api/auth/organization/invite-member", {
    data: { email: memberEmail, role: "member" },
    headers: origin,
  });
  expect(invite.ok()).toBe(true);
  const accepted = await member.request.post("/api/auth/organization/accept-invitation", {
    data: { invitationId: ((await invite.json()) as { id: string }).id },
    headers: origin,
  });
  expect(accepted.ok()).toBe(true);

  // The member's browser has the team org active and a working notes page.
  const page = await member.newPage();
  await page.goto("/");
  await expect(page.getByRole("button", { name: `Organization: Team ${stamp}` })).toBeVisible();
  await page.waitForLoadState("networkidle");

  // The owner removes them. Their open page still shows the team org.
  const removed = await owner.request.post("/api/auth/organization/remove-member", {
    data: { memberIdOrEmail: memberEmail },
    headers: origin,
  });
  expect(removed.ok()).toBe(true);

  // Their next request (adding a note) fails with not_a_member; the page recovers by itself.
  const title = `after removal ${stamp}`;
  await page.getByPlaceholder("New note").fill(title);
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("button", { name: "Organization: Removed Tester" })).toBeVisible();
  // A working page: adding a note now succeeds in the personal org.
  await page.waitForLoadState("networkidle");
  await page.getByPlaceholder("New note").fill(title);
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toBeVisible();

  await owner.close();
  await member.close();
});
