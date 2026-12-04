// PRD 3.2: a removed member's session keeps the removed org active, so their next API request
// gets the coded not_a_member error. On that code the web app sets the personal org active and
// reloads.
import type { SessionSource } from "./session";

/** The API's error body is thrown as is by the generated client: `{ error: { code } }`. */
export function isNotAMember(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("error" in error)) return false;
  const inner = error.error;
  return (
    typeof inner === "object" && inner !== null && "code" in inner && inner.code === "not_a_member"
  );
}

/**
 * Returns the handler for failed queries and mutations. Several requests can fail together, so
 * the recovery runs once. When the personal org cannot be set there is no reload: the same
 * error would come back and loop. A failed or rejected activation is not final: the next
 * not_a_member error may try again (it never reloads on failure, so there is no loop).
 */
export function createNotAMemberHandler(
  source: Pick<SessionSource, "activatePersonalOrganization">,
  reload: () => void,
): (error: unknown) => Promise<void> {
  let running: Promise<void> | null = null;
  return (error) => {
    if (!isNotAMember(error)) return Promise.resolve();
    running ??= source
      .activatePersonalOrganization()
      .catch(() => false)
      .then((ok) => {
        if (ok) reload();
      })
      .finally(() => {
        running = null;
      });
    return running;
  };
}
