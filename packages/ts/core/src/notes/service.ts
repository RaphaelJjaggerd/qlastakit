// Notes logic. Plain functions: the database and the org context come in as arguments.
import { notes, type Db } from "@qlastakit/db";
import { desc, eq } from "drizzle-orm";
import { CodedError } from "../errors";
import { requireOrg, type OrgContext } from "../org";
import { CreateNote, type Note } from "./schema";

function toNote(row: typeof notes.$inferSelect): Note {
  const { organizationId: _org, ...rest } = row;
  return { ...rest, createdAt: row.createdAt.toISOString() };
}

export async function listNotes(db: Db, ctx: OrgContext): Promise<Note[]> {
  const orgId = await requireOrg(db, ctx);
  const rows = await db
    .select()
    .from(notes)
    .where(eq(notes.organizationId, orgId))
    .orderBy(desc(notes.createdAt))
    .limit(100);
  return rows.map(toNote);
}

export async function createNote(db: Db, ctx: OrgContext, input: unknown): Promise<Note> {
  const parsed = CreateNote.safeParse(input);
  if (!parsed.success) throw new CodedError("validation_error", "Invalid note");
  const orgId = await requireOrg(db, ctx);
  const [row] = await db
    .insert(notes)
    .values({ ...parsed.data, organizationId: orgId })
    .returning();
  if (!row) throw new Error("insert returned no row");
  return toNote(row);
}
