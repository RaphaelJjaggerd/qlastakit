// Avatar and org logo uploads on the fake storage adapter (PRD 2.4): signing limits, the
// oversize-object deletion at save, and the owner/admin limit on the org logo.
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFakeStorageAdapter } from "../../adapters/storage/adapter";
import { createOrg, postAuthed, signUpUser } from "../../../test/auth";
import { startApp } from "../../../test/harness";
import { testUrl } from "../../../test/urls";

const storage = createFakeStorageAdapter({ publicBase: "http://files.test" });
let app: Awaited<ReturnType<typeof startApp>>;
const sql = postgres(testUrl, { max: 1, onnotice: () => {} });
beforeAll(async () => {
  app = await startApp({ storage });
});
afterAll(async () => {
  await app.close();
  await sql.end();
});

const errorCode = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;
const PNG = { contentType: "image/png", size: 1000 };

async function userId(email: string) {
  const [u] = await sql<{ id: string }[]>`select id from "user" where email = ${email}`;
  return u!.id;
}
const imageOf = async (id: string) =>
  (await sql<{ image: string | null }[]>`select image from "user" where id = ${id}`)[0]!.image;
const logoOf = async (id: string) =>
  (await sql<{ logo: string | null }[]>`select logo from organization where id = ${id}`)[0]!.logo;

async function activeOrg(cookie: string, orgId: string) {
  const set = await postAuthed(app.baseUrl, cookie, "/auth/organization/set-active", {
    organizationId: orgId,
  });
  expect(set.status).toBe(200);
}

// A user who owns a fresh active org.
async function ownedOrg() {
  const owner = await signUpUser(app.baseUrl);
  const org = await createOrg(app.baseUrl, owner.cookie, "Logo Co");
  const orgId = org.body.id!;
  await activeOrg(owner.cookie, orgId);
  return { orgId, owner: owner.cookie };
}

// The same org plus a second user who is a member of it with `role`.
async function orgWith(role: string) {
  const { orgId, owner } = await ownedOrg();
  const other = await signUpUser(app.baseUrl);
  await sql`insert into member (organization_id, user_id, role) values (${orgId}, ${await userId(other.email)}, ${role})`;
  await activeOrg(other.cookie, orgId);
  return { orgId, owner, other: other.cookie };
}

describe("avatar", () => {
  it("refuses to sign without a session", async () => {
    const res = await fetch(`${app.baseUrl}/uploads/avatar/sign`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(PNG),
    });
    expect(res.status).toBe(401);
  });

  it("refuses to sign a wrong type", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const res = await postAuthed(app.baseUrl, cookie, "/uploads/avatar/sign", {
      contentType: "image/gif",
      size: 1000,
    });
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("invalid_file_type");
  });

  it("refuses to sign a declared size over 2 MB", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const res = await postAuthed(app.baseUrl, cookie, "/uploads/avatar/sign", {
      contentType: "image/png",
      size: 2 * 1024 * 1024 + 1,
    });
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("file_too_large");
  });

  it("signs the user's own fixed key and saves a versioned URL after upload", async () => {
    const { cookie, email } = await signUpUser(app.baseUrl);
    const id = await userId(email);
    const sign = await postAuthed(app.baseUrl, cookie, "/uploads/avatar/sign", PNG);
    expect(sign.status).toBe(201);
    expect(((await sign.json()) as { uploadUrl: string }).uploadUrl).toContain(`avatars/${id}`);
    storage.put(`avatars/${id}`, { size: 1000, contentType: "image/png" });
    const save = await postAuthed(app.baseUrl, cookie, "/uploads/avatar/save", {});
    expect(save.status).toBe(201);
    expect(await imageOf(id)).toMatch(new RegExp(`^http://files.test/avatars/${id}\\?v=\\d+$`));
  });

  it("deletes an oversize object at save and clears the saved URL", async () => {
    const { cookie, email } = await signUpUser(app.baseUrl);
    const id = await userId(email);
    storage.put(`avatars/${id}`, { size: 1000, contentType: "image/png" });
    expect((await postAuthed(app.baseUrl, cookie, "/uploads/avatar/save", {})).status).toBe(201);
    expect(await imageOf(id)).not.toBeNull();

    storage.put(`avatars/${id}`, { size: 3 * 1024 * 1024, contentType: "image/png" });
    const save = await postAuthed(app.baseUrl, cookie, "/uploads/avatar/save", {});
    expect(save.status).toBe(400);
    expect(await errorCode(save)).toBe("invalid_upload");
    expect(storage.has(`avatars/${id}`)).toBe(false);
    expect(await imageOf(id)).toBeNull();
  });

  it("takes the browser's PUT on the fake route, saves it and serves it back", async () => {
    const { cookie, email } = await signUpUser(app.baseUrl);
    const id = await userId(email);
    const bytes = Buffer.from("not really a png");
    const put = await fetch(`${app.baseUrl}/fake-storage/avatars/${id}?fake_upload=1`, {
      method: "PUT",
      headers: { "content-type": "image/png" },
      body: bytes,
    });
    expect(put.status).toBe(200);
    expect((await postAuthed(app.baseUrl, cookie, "/uploads/avatar/save", {})).status).toBe(201);
    const read = await fetch(`${app.baseUrl}/fake-storage/avatars/${id}`);
    expect(read.status).toBe(200);
    expect(read.headers.get("content-type")).toContain("image/png");
    expect(Buffer.from(await read.arrayBuffer())).toEqual(bytes);
    expect((await fetch(`${app.baseUrl}/fake-storage/avatars/nobody`)).status).toBe(404);
  });

  it("refuses to save when nothing was uploaded", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const save = await postAuthed(app.baseUrl, cookie, "/uploads/avatar/save", {});
    expect(save.status).toBe(400);
    expect(await errorCode(save)).toBe("upload_missing");
  });
});

describe("org logo", () => {
  it("refuses a member signing a logo", async () => {
    const { other } = await orgWith("member");
    const res = await postAuthed(app.baseUrl, other, "/uploads/org-logo/sign", PNG);
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("forbidden");
  });

  it("refuses a member saving a logo, even with an object uploaded, and leaves it unset", async () => {
    const { orgId, other } = await orgWith("member");
    storage.put(`org-logos/${orgId}`, { size: 1000, contentType: "image/png" });
    const res = await postAuthed(app.baseUrl, other, "/uploads/org-logo/save", {});
    expect(res.status).toBe(403);
    expect(await logoOf(orgId)).toBeNull();
  });

  it("lets an admin sign and save, and refuses a bad type at signing", async () => {
    const { orgId, other } = await orgWith("admin");
    const bad = await postAuthed(app.baseUrl, other, "/uploads/org-logo/sign", {
      contentType: "application/pdf",
      size: 10,
    });
    expect(await errorCode(bad)).toBe("invalid_file_type");
    const sign = await postAuthed(app.baseUrl, other, "/uploads/org-logo/sign", PNG);
    expect(sign.status).toBe(201);
    expect(((await sign.json()) as { uploadUrl: string }).uploadUrl).toContain(
      `org-logos/${orgId}`,
    );
    storage.put(`org-logos/${orgId}`, { size: 1000, contentType: "image/png" });
    expect((await postAuthed(app.baseUrl, other, "/uploads/org-logo/save", {})).status).toBe(201);
    expect(await logoOf(orgId)).toMatch(/^http:\/\/files.test\/org-logos\/.+\?v=\d+$/);
  });

  it("deletes an oversize logo at save and clears the saved URL", async () => {
    const { orgId, owner } = await ownedOrg();
    storage.put(`org-logos/${orgId}`, { size: 1000, contentType: "image/webp" });
    expect((await postAuthed(app.baseUrl, owner, "/uploads/org-logo/save", {})).status).toBe(201);
    storage.put(`org-logos/${orgId}`, { size: 5 * 1024 * 1024, contentType: "image/webp" });
    const save = await postAuthed(app.baseUrl, owner, "/uploads/org-logo/save", {});
    expect(save.status).toBe(400);
    expect(storage.has(`org-logos/${orgId}`)).toBe(false);
    expect(await logoOf(orgId)).toBeNull();
  });
});
