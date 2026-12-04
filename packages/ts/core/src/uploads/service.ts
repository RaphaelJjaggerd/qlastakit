// Avatar and org logo uploads (PRD 2.4). Two steps: `sign` checks the declared type and size
// and returns a PUT URL for the one fixed key; `save` reads the stored object, deletes it and
// clears the saved URL when it is the wrong type or size, else saves the public URL with a
// version query so caches refresh. A signed PUT cannot carry a size range, hence the save check.
import { organization, user, type Db } from "@qlastakit/db";
import { eq } from "drizzle-orm";
import { CodedError } from "../errors";
import { requireOrgRole, type OrgContext, type Role } from "../org";
import type { StorageAdapter } from "./adapter";
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  SignUploadInput,
  type SaveUploadResult,
  type SignUploadResult,
} from "./schema";

// Only an owner or admin changes the org's look (PRD 2.3).
const LOGO_ROLES: readonly Role[] = ["owner", "admin"];

const avatarKey = (userId: string) => `avatars/${userId}`;
const logoKey = (orgId: string) => `org-logos/${orgId}`;

function parseSign(input: unknown): SignUploadInput {
  const parsed = SignUploadInput.safeParse(input);
  if (!parsed.success) throw new CodedError("validation_error", "Invalid upload request");
  const { contentType, size } = parsed.data;
  if (!(IMAGE_TYPES as readonly string[]).includes(contentType)) {
    throw new CodedError("invalid_file_type", "Use a PNG, JPEG or WebP image");
  }
  if (size > MAX_IMAGE_BYTES) throw new CodedError("file_too_large", "The image is over 2 MB");
  return parsed.data;
}

async function sign(
  adapter: StorageAdapter,
  key: string,
  input: unknown,
): Promise<SignUploadResult> {
  const { contentType } = parseSign(input);
  const { uploadUrl } = await adapter.signUpload({ key, contentType });
  return { uploadUrl, contentType };
}

// Checks the stored object. Returns the URL to save, or null after deleting a bad object.
async function checkStored(adapter: StorageAdapter, key: string): Promise<string | null> {
  const stored = await adapter.head(key);
  if (!stored) throw new CodedError("upload_missing", "No uploaded image found");
  const okType =
    stored.contentType !== null && (IMAGE_TYPES as readonly string[]).includes(stored.contentType);
  if (!okType || stored.size > MAX_IMAGE_BYTES) {
    await adapter.remove(key);
    return null;
  }
  return `${adapter.publicUrl(key)}?v=${Date.now()}`;
}

function rejected(): never {
  throw new CodedError("invalid_upload", "The uploaded image was too large or the wrong type");
}

/** Signs an upload of the caller's own avatar. */
export function signAvatar(adapter: StorageAdapter, ctx: OrgContext, input: unknown) {
  return sign(adapter, avatarKey(ctx.userId), input);
}

/** Saves the uploaded avatar's URL, or clears it and deletes the object when it is invalid. */
export async function saveAvatar(
  db: Db,
  adapter: StorageAdapter,
  ctx: OrgContext,
): Promise<SaveUploadResult> {
  const url = await checkStored(adapter, avatarKey(ctx.userId));
  await db.update(user).set({ image: url, updatedAt: new Date() }).where(eq(user.id, ctx.userId));
  if (!url) rejected();
  return { url };
}

/** Signs an upload of the active org's logo. Owners and admins only. */
export async function signOrgLogo(
  db: Db,
  adapter: StorageAdapter,
  ctx: OrgContext,
  input: unknown,
) {
  const { orgId } = await requireOrgRole(db, ctx, LOGO_ROLES);
  return sign(adapter, logoKey(orgId), input);
}

/** Saves the uploaded logo's URL, or clears it and deletes the object when it is invalid. */
export async function saveOrgLogo(
  db: Db,
  adapter: StorageAdapter,
  ctx: OrgContext,
): Promise<SaveUploadResult> {
  const { orgId } = await requireOrgRole(db, ctx, LOGO_ROLES);
  const url = await checkStored(adapter, logoKey(orgId));
  await db.update(organization).set({ logo: url }).where(eq(organization.id, orgId));
  if (!url) rejected();
  return { url };
}
