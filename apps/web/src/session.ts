// The session behind an interface, backed by Better Auth's httpOnly cookie session.
import { createServerOnlyFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { appConfig } from "@/config/app.config";
import type { WebAuthClient } from "./auth-client";

export type Role = "owner" | "admin" | "member";

export interface Session {
  user: { name: string; email: string; image?: string | null };
  authority: Role[];
}

export interface OrgSummary {
  id: string;
  name: string;
  logo?: string | null;
}

export interface SessionSource {
  get(): Promise<Session | null>;
  signOut(): Promise<void>;
  /** Resolve to Better Auth's error code on failure (`""` when it sent none), null on success. */
  signIn(email: string, password: string, callbackURL?: string): Promise<string | null>;
  /**
   * Sends the browser to Google. It comes back to `callbackURL`, or to `errorCallbackURL` with
   * `?error=<code>` (`account_not_linked` for an unverified password account). Resolves to an
   * error code only when the redirect could not start, null otherwise.
   */
  signInWithGoogle(callbackURL: string, errorCallbackURL: string): Promise<string | null>;
  signUp(
    name: string,
    email: string,
    password: string,
    callbackURL?: string,
  ): Promise<string | null>;
  /** Accepts an invitation for the signed-in user. Resolves to the error code, null on success. */
  acceptInvitation(invitationId: string): Promise<string | null>;
  /** Asks for a reset email. The API answers the same for any address, so success says nothing about it. */
  requestPasswordReset(email: string): Promise<string | null>;
  /** Sets the new password with the token from the emailed link. */
  resetPassword(token: string, newPassword: string): Promise<string | null>;
  /** The user's orgs and the active one (null when the session has none). */
  organizations(): Promise<{ orgs: OrgSummary[]; activeId: string | null }>;
  /** Creates an org and makes it active. Resolves to the error code, null on success. */
  createOrganization(name: string): Promise<string | null>;
  setActiveOrganization(organizationId: string): Promise<string | null>;
  /** Makes the user's personal org active. Resolves to false when it could not be done. */
  activatePersonalOrganization(): Promise<boolean>;
  renameOrganization(organizationId: string, name: string): Promise<string | null>;
  /** The active org's members. */
  members(): Promise<MemberSummary[]>;
  /** Resolves to the error code, null on success. */
  updateMemberRole(memberId: string, role: "admin" | "member"): Promise<string | null>;
  removeMember(memberId: string): Promise<string | null>;
  /** Changes the signed-in user's display name. Resolves to the error code, null on success. */
  updateName(name: string): Promise<string | null>;
  /**
   * Changes the password and signs out every other session. Resolves to the error code, null
   * on success.
   */
  changePassword(currentPassword: string, newPassword: string): Promise<string | null>;
}

export interface MemberSummary {
  id: string;
  name: string;
  email: string;
  roles: Role[];
  /** The signed-in user's own membership. */
  self: boolean;
}

// Better Auth wants a slug; v1 has none in URLs (PRD 3.2), so it is the name's slug plus a
// random suffix that keeps same-name orgs apart.
function slugFor(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "org"}-${crypto.randomUUID().slice(0, 8)}`;
}

// On the server the before-load check has no browser cookie of its own: forward the one on
// the incoming request (PRD 3.3). In the browser the cookie goes with the request itself.
// Server-only, not a server function: a server function is a public RPC endpoint any page
// script can call, and it would hand the httpOnly session token back to the browser.
const incomingCookie = createServerOnlyFn(() => getRequestHeader("cookie") ?? null);

function forwardedHeaders(): Record<string, string> {
  if (typeof window !== "undefined") return {};
  const cookie = incomingCookie();
  return cookie ? { cookie } : {};
}

const allRoles: readonly string[] = ["owner", "admin", "member"];

// Better Auth stores a member's role as a string, comma-separated when there are several.
function roles(role: unknown): Role[] {
  if (typeof role !== "string") return [];
  return role.split(",").filter((r): r is Role => allRoles.includes(r));
}

/**
 * Reads the session from Better Auth. The authority is the active member's org role (PRD 2.3),
 * so a route that names roles passes only for them.
 */
export function createAuthSession(client: WebAuthClient): SessionSource {
  return {
    get: async () => {
      const { data } = await client.getSession({
        fetchOptions: { headers: forwardedHeaders() },
      });
      if (!data) return null;
      // The active member's role comes with the session (PRD 3.3). No active org, or a
      // refused call (a removed member), leaves no roles.
      const active = data.session.activeOrganizationId
        ? await client.organization.getActiveMember({
            fetchOptions: { headers: forwardedHeaders() },
          })
        : null;
      return {
        user: { name: data.user.name, email: data.user.email, image: data.user.image },
        authority: roles(active?.data?.role),
      };
    },
    signOut: async () => {
      await client.signOut();
    },
    signIn: async (email, password, callbackURL = appConfig.emailVerifiedPath) => {
      // The callback is for the fresh link an unverified attempt sends.
      const { error } = await client.signIn.email({ email, password, callbackURL });
      return error ? (error.code ?? "") : null;
    },
    signInWithGoogle: async (callbackURL, errorCallbackURL) => {
      const { error } = await client.signIn.social({
        provider: "google",
        callbackURL,
        errorCallbackURL,
      });
      return error ? (error.code ?? "") : null;
    },
    signUp: async (name, email, password, callbackURL = appConfig.emailVerifiedPath) => {
      // No session comes back: the address must be verified first (PRD 2.3).
      const { error } = await client.signUp.email({ name, email, password, callbackURL });
      return error ? (error.code ?? "") : null;
    },
    acceptInvitation: async (invitationId) => {
      const { error } = await client.organization.acceptInvitation({ invitationId });
      return error ? (error.code ?? "") : null;
    },
    requestPasswordReset: async (email) => {
      const { error } = await client.requestPasswordReset({
        email,
        redirectTo: appConfig.resetPasswordPath,
      });
      return error ? (error.code ?? "") : null;
    },
    resetPassword: async (token, newPassword) => {
      const { error } = await client.resetPassword({ token, newPassword });
      return error ? (error.code ?? "") : null;
    },
    organizations: async () => {
      const [list, current] = await Promise.all([client.organization.list(), client.getSession()]);
      return {
        orgs: (list.data ?? []).map((o) => ({ id: o.id, name: o.name, logo: o.logo })),
        activeId: current.data?.session.activeOrganizationId ?? null,
      };
    },
    createOrganization: async (name) => {
      const { error } = await client.organization.create({ name, slug: slugFor(name) });
      return error ? (error.code ?? "") : null;
    },
    setActiveOrganization: async (organizationId) => {
      const { error } = await client.organization.setActive({ organizationId });
      return error ? (error.code ?? "") : null;
    },
    activatePersonalOrganization: async () => {
      const list = await client.organization.list();
      const personal = (list.data ?? []).find((o) => o.personal === true);
      if (!personal) return false;
      const { error } = await client.organization.setActive({ organizationId: personal.id });
      return !error;
    },
    renameOrganization: async (organizationId, name) => {
      const { error } = await client.organization.update({ organizationId, data: { name } });
      return error ? (error.code ?? "") : null;
    },
    members: async () => {
      const [list, current] = await Promise.all([
        client.organization.listMembers(),
        client.getSession(),
      ]);
      const me = current.data?.user.id;
      return (list.data?.members ?? []).map((m) => ({
        id: m.id,
        name: m.user.name,
        email: m.user.email,
        roles: roles(m.role),
        self: m.userId === me,
      }));
    },
    updateMemberRole: async (memberId, role) => {
      const { error } = await client.organization.updateMemberRole({ memberId, role });
      return error ? (error.code ?? "") : null;
    },
    removeMember: async (memberId) => {
      const { error } = await client.organization.removeMember({ memberIdOrEmail: memberId });
      return error ? (error.code ?? "") : null;
    },
    updateName: async (name) => {
      const { error } = await client.updateUser({ name });
      return error ? (error.code ?? "") : null;
    },
    changePassword: async (currentPassword, newPassword) => {
      const { error } = await client.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      return error ? (error.code ?? "") : null;
    },
  };
}
