// PRD 3.2: a removed member's session keeps the removed org active; their next API request
// gets the coded not_a_member error, and on that code the web app sets the personal org
// active and reloads.
import { describe, expect, it, vi } from "vitest";
import { createNotAMemberHandler, isNotAMember } from "./not-a-member";

const notAMember = { error: { code: "not_a_member", message: "You are not a member" } };

describe("isNotAMember", () => {
  it("is true only for the API's not_a_member error body", () => {
    expect(isNotAMember(notAMember)).toBe(true);
    expect(isNotAMember({ error: { code: "forbidden" } })).toBe(false);
    expect(isNotAMember(new Error("boom"))).toBe(false);
    expect(isNotAMember(null)).toBe(false);
    expect(isNotAMember(undefined)).toBe(false);
  });
});

describe("createNotAMemberHandler", () => {
  it("sets the personal org active, then reloads", async () => {
    const order: string[] = [];
    const activate = vi.fn(async () => {
      order.push("activate");
      return true;
    });
    const reload = vi.fn(() => {
      order.push("reload");
    });
    const handle = createNotAMemberHandler({ activatePersonalOrganization: activate }, reload);
    await handle(notAMember);
    expect(order).toEqual(["activate", "reload"]);
  });

  it("ignores other errors", async () => {
    const activate = vi.fn(async () => true);
    const reload = vi.fn();
    const handle = createNotAMemberHandler({ activatePersonalOrganization: activate }, reload);
    await handle({ error: { code: "forbidden" } });
    await handle(new Error("boom"));
    expect(activate).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload when the personal org could not be set (no reload loop)", async () => {
    const reload = vi.fn();
    const handle = createNotAMemberHandler(
      { activatePersonalOrganization: async () => false },
      reload,
    );
    await handle(notAMember);
    expect(reload).not.toHaveBeenCalled();
  });

  it("runs once when several requests fail at the same time", async () => {
    const activate = vi.fn(async () => true);
    const reload = vi.fn();
    const handle = createNotAMemberHandler({ activatePersonalOrganization: activate }, reload);
    await Promise.all([handle(notAMember), handle(notAMember), handle(notAMember)]);
    expect(activate).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("tries again on a later error after a failed activation", async () => {
    const activate = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const reload = vi.fn();
    const handle = createNotAMemberHandler({ activatePersonalOrganization: activate }, reload);
    await handle(notAMember);
    expect(reload).not.toHaveBeenCalled();
    await handle(notAMember);
    expect(activate).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("treats a rejected activation as a failure: no reload, no throw, retry allowed", async () => {
    const activate = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(true);
    const reload = vi.fn();
    const handle = createNotAMemberHandler({ activatePersonalOrganization: activate }, reload);
    await expect(handle(notAMember)).resolves.toBeUndefined();
    expect(reload).not.toHaveBeenCalled();
    await handle(notAMember);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
