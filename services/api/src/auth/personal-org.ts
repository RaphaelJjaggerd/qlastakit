// Personal org (PRD 2.3): Better Auth makes none at sign-up and leaves the active org null at
// sign-in, so a user-create hook makes the org and a session-create hook sets it active.
import { member, organization, type Db } from "@qlastakit/db";
import { and, eq, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";

const MAX_TRIES = 5;

// Lowercase words joined by dashes; "user" when nothing usable is left.
function slugBase(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "user";
}

const isUniqueViolation = (e: unknown) =>
  typeof e === "object" &&
  e !== null &&
  ((e as { code?: string }).code === "23505" ||
    (e as { cause?: { code?: string } }).cause?.code === "23505");

// The user's personal org id, or undefined when they have none.
async function findPersonalOrg(db: Pick<Db, "select">, userId: string) {
  const [row] = await db
    .select({ id: organization.id })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(
      and(eq(member.userId, userId), eq(member.role, "owner"), eq(organization.personal, true)),
    )
    .limit(1);
  return row?.id;
}

// Makes the user's personal org (named after them, owner member) unless one exists, and
// returns its id. A per-user advisory lock makes two callers (the user-create hook and a
// first sign-in) produce one org. The slug is the name's slug, then on a conflict the same with
// a random suffix; the unique index decides, never a check first.
export async function ensurePersonalOrg(
  db: Db,
  user: { id: string; name: string },
): Promise<string> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`personal-org:${user.id}`}))`);
    const existing = await findPersonalOrg(tx, user.id);
    if (existing) return existing;

    const base = slugBase(user.name);
    for (let attempt = 0; ; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${randomBytes(4).toString("hex")}`;
      try {
        // A savepoint, so a slug conflict does not abort the outer transaction.
        return await tx.transaction(async (sp) => {
          const [org] = await sp
            .insert(organization)
            .values({ name: user.name, slug, personal: true })
            .returning({ id: organization.id });
          await sp
            .insert(member)
            .values({ organizationId: org!.id, userId: user.id, role: "owner" });
          return org!.id;
        });
      } catch (e) {
        if (!isUniqueViolation(e) || attempt >= MAX_TRIES - 1) throw e;
      }
    }
  });
}

// The id to put on a new session: the user's personal org, made now if the user-create hook
// did not (it failed, or the user predates the plugin).
export async function personalOrgForSession(db: Db, user: { id: string; name: string }) {
  return (await findPersonalOrg(db, user.id)) ?? (await ensurePersonalOrg(db, user));
}
