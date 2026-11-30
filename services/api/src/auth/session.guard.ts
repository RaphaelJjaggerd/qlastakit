// Requires a Better Auth session on a route. No session is a coded 401, not a redirect.
import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import { CodedError, type OrgContext } from "@qlastakit/core";
import { fromNodeHeaders } from "better-auth/node";
import type { Request } from "express";
import type { Auth } from "./auth";

export const AUTH = Symbol("AUTH");

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AUTH) private readonly auth: Auth) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) throw new CodedError("unauthenticated", "Sign in to continue");
    const active = (session.session as { activeOrganizationId?: string | null })
      .activeOrganizationId;
    const ctx: OrgContext = { userId: session.user.id, orgId: active ?? null };
    (req as Request & { orgContext?: OrgContext }).orgContext = ctx;
    return true;
  }
}

/** The org context the session guard built for this request (PRD 3.1, 3.2). */
export const Org = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const ctx = context.switchToHttp().getRequest<Request & { orgContext?: OrgContext }>().orgContext;
  if (!ctx) throw new Error("Org used on a route without SessionGuard");
  return ctx;
});
