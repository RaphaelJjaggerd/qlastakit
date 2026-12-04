// The AI chat demo's per-user daily message cap (PRD 2.4). The day is the UTC date, so the
// count resets at 00:00 UTC. One upsert counts and checks together: the row is only updated
// while it is under the cap, so concurrent requests cannot overshoot it. `dailyCap` is at
// least 1 (the env schema enforces it). `setWhere` on `onConflictDoUpdate` is from the installed
// drizzle-orm types and sources, not the docs.
import { aiUsage, type Db } from "@qlastakit/db";
import { sql } from "drizzle-orm";
import { CodedError } from "../errors";

/** Counts one message for the user, or throws `rate_limited` when today's cap is used up. */
export async function takeAiMessage(
  db: Db,
  userId: string,
  dailyCap: number,
  now: Date = new Date(),
): Promise<void> {
  const day = now.toISOString().slice(0, 10);
  const taken = await db
    .insert(aiUsage)
    .values({ userId, day, count: 1 })
    .onConflictDoUpdate({
      target: [aiUsage.userId, aiUsage.day],
      set: { count: sql`${aiUsage.count} + 1` },
      setWhere: sql`${aiUsage.count} < ${dailyCap}`,
    })
    .returning({ count: aiUsage.count });
  if (taken.length === 0) {
    throw new CodedError("rate_limited", "You have used today's AI messages. Try again tomorrow.");
  }
}
