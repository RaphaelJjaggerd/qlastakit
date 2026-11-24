// Requires a Better Auth session on a route. No session is a coded 401, not a redirect.
import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { CodedError } from "@qlastakit/core";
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
    return true;
  }
}
