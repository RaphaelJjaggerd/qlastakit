// Invites (PRD 2.3): invite by email, accept (existing and new user), cancel, the two caps and
// the role restriction. The invite email is read from the console adapter's folder.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createOrg,
  postAuthed,
  signIn,
  signUpUnverified,
  signUpUser,
  verificationLink,
} from "../../test/auth";
import { startApp } from "../../test/harness";
import { waitFor } from "../../test/wait";
import { loadEnv } from "../env";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp({
    env: { ...loadEnv(), INVITE_ADDRESS_HOUR_MAX: 2, INVITE_ORG_DAY_MAX: 2 },
  });
});
afterAll(() => app.close());

type Body = { id?: string; code?: string };

// A fresh owner with a fresh org to invite into.
async function owner() {
  const { cookie } = await signUpUser(app.baseUrl);
  const orgId = (await createOrg(app.baseUrl, cookie, "team")).body.id!;
  return { cookie, orgId };
}

async function invite(cookie: string, organizationId: string, email: string, role = "member") {
  const res = await postAuthed(app.baseUrl, cookie, "/auth/organization/invite-member", {
    email,
    role,
    organizationId,
  });
  return { status: res.status, body: (await res.json()) as Body };
}

// The invitation id in the link of the newest email to `email`, plus the link's query.
// The invite is a queued job, so an older email to the address (the verification mail) may
// still be the newest one: poll until the newest is the invite.
async function invitationFromEmail(email: string) {
  let found: Awaited<ReturnType<typeof verificationLink>> | undefined;
  await waitFor(async () => {
    found = await verificationLink(app.baseUrl, email);
    return found.url.includes("/accept-invitation/");
  });
  const link = new URL(found!.url);
  return {
    html: found!.html,
    id: link.pathname.split("/").pop()!,
    path: link.pathname,
    email: link.searchParams.get("email"),
  };
}

const accept = (cookie: string, invitationId: string) =>
  postAuthed(app.baseUrl, cookie, "/auth/organization/accept-invitation", { invitationId });

async function orgIds(cookie: string) {
  const res = await fetch(`${app.baseUrl}/auth/organization/list`, { headers: { cookie } });
  return ((await res.json()) as { id: string }[]).map((o) => o.id);
}

const address = () => `${randomUUID()}@example.com`;

describe("invites", () => {
  it("invites an existing user, who accepts and joins", async () => {
    const { cookie, orgId } = await owner();
    const guest = await signUpUser(app.baseUrl);
    expect((await invite(cookie, orgId, guest.email)).status).toBe(200);

    const link = await invitationFromEmail(guest.email);
    expect(link.path).toMatch(/^\/accept-invitation\/[0-9a-f-]{36}$/);
    expect(link.email).toBe(guest.email);

    expect(await orgIds(guest.cookie)).not.toContain(orgId);
    expect((await accept(guest.cookie, link.id)).status).toBe(200);
    expect(await orgIds(guest.cookie)).toContain(orgId);
  });

  it("invites a new user, who signs up, verifies and then accepts", async () => {
    const { cookie, orgId } = await owner();
    const email = address();
    expect((await invite(cookie, orgId, email)).status).toBe(200);
    const link = await invitationFromEmail(email);

    // Sign-up opens no session; the address is verified from its own email, not the invite.
    await signUpUnverified(app.baseUrl, email);
    const verify = await verificationLink(app.baseUrl, email, link.html);
    await fetch(verify.url, { redirect: "manual" });
    const { response, cookie: guestCookie } = await signIn(app.baseUrl, email);
    expect(response.status).toBe(200);

    expect((await accept(guestCookie, link.id)).status).toBe(200);
    expect(await orgIds(guestCookie)).toContain(orgId);
  });

  it("does not let another user accept an invite meant for someone else", async () => {
    const { cookie, orgId } = await owner();
    const target = address();
    await invite(cookie, orgId, target);
    const link = await invitationFromEmail(target);
    const stranger = await signUpUser(app.baseUrl);
    const refused = await accept(stranger.cookie, link.id);
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { code: string }).code).toBe(
      "YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION",
    );
    expect(await orgIds(stranger.cookie)).not.toContain(orgId);
  });

  it("cancels a pending invite, and it can no longer be accepted", async () => {
    const { cookie, orgId } = await owner();
    const guest = await signUpUser(app.baseUrl);
    const sent = await invite(cookie, orgId, guest.email);
    const link = await invitationFromEmail(guest.email);

    const cancel = await postAuthed(app.baseUrl, cookie, "/auth/organization/cancel-invitation", {
      invitationId: sent.body.id,
    });
    expect(cancel.status).toBe(200);
    const gone = await accept(guest.cookie, link.id);
    expect(gone.status).toBe(400);
    expect(((await gone.json()) as { code: string }).code).toBe("INVITATION_NOT_FOUND");
    expect(await orgIds(guest.cookie)).not.toContain(orgId);
  });

  it("accepts only the roles admin and member", async () => {
    const { cookie, orgId } = await owner();
    const refused = await invite(cookie, orgId, address(), "owner");
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe("invalid_invite_role");
    expect((await invite(cookie, orgId, address(), "admin")).status).toBe(200);
  });

  it("caps invites per recipient address per hour with a coded 429", async () => {
    const { cookie } = await signUpUser(app.baseUrl);
    const email = address();
    const orgs = await Promise.all(
      ["a", "b", "c"].map(async (n) => (await createOrg(app.baseUrl, cookie, n)).body.id!),
    );
    expect((await invite(cookie, orgs[0]!, email)).status).toBe(200);
    expect((await invite(cookie, orgs[1]!, email)).status).toBe(200);
    const third = await invite(cookie, orgs[2]!, email);
    expect(third.status).toBe(429);
    expect(third.body.code).toBe("rate_limited");
  });

  it("caps invites per org per day with a coded 429", async () => {
    const { cookie, orgId } = await owner();
    expect((await invite(cookie, orgId, address())).status).toBe(200);
    expect((await invite(cookie, orgId, address())).status).toBe(200);
    const third = await invite(cookie, orgId, address());
    expect(third.status).toBe(429);
    expect(third.body.code).toBe("rate_limited");
  });
});
