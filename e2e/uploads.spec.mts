import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// Card 3.4 runtime check: the avatar and the org logo upload to the local S3 container and
// display. Needs the container and bucket (`pnpm db:up`, `pnpm storage:init`) and
// SMOKE_STORAGE=s3; skipped otherwise, since CI has no container.
test.skip(process.env.SMOKE_STORAGE !== "s3", "needs SMOKE_STORAGE=s3 and the local S3 container");

// A real 1x1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64",
);

async function emailLink(email: string, contains: string): Promise<string> {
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

test("the avatar and the org logo upload and display", async ({ browser, baseURL }) => {
  const stamp = Date.now();
  const email = `upload-${stamp}@example.com`;
  const password = "correct horse battery staple";
  const origin = { origin: baseURL! };
  const context = await browser.newContext({ baseURL });
  const errors: string[] = [];

  const up = await context.request.post("/api/auth/sign-up/email", {
    data: { name: "Upload Tester", email, password },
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

  const page = await context.newPage();
  page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
  page.on("pageerror", (err) => errors.push(err.message));
  const file = { name: "pixel.png", mimeType: "image/png", buffer: PNG };

  // Avatar: upload from the profile page, see it, and see it again after a reload.
  await page.goto("/settings/profile");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Photo").setInputFiles(file);
  await expect(page.getByText("Image saved.")).toBeVisible();
  const avatar = page.locator("[data-slot=avatar-image]").first();
  await expect(avatar).toHaveAttribute("src", /\/avatars\/.+\?v=\d+$/);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-slot=avatar-image]").first()).toHaveAttribute(
    "src",
    /\/avatars\/.+\?v=\d+$/,
  );
  const avatarSrc = (await page.locator("[data-slot=avatar-image]").first().getAttribute("src"))!;
  const read = await context.request.get(avatarSrc);
  expect(read.status()).toBe(200);
  expect(read.headers()["content-type"]).toBe("image/png");

  // Org logo: the personal org is active; the owner uploads its logo on the general page.
  await page.goto("/settings/organization");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Logo").setInputFiles(file);
  await expect(page.getByText("Image saved.")).toBeVisible();
  await page.reload();
  await page.waitForLoadState("networkidle");
  const logo = page.locator("[data-slot=avatar-image]").first();
  await expect(logo).toHaveAttribute("src", /\/org-logos\/.+\?v=\d+$/);
  const logoRead = await context.request.get((await logo.getAttribute("src"))!);
  expect(logoRead.status()).toBe(200);

  await context.close();
  expect(errors).toEqual([]);
});
