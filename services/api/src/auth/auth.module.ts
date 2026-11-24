import { type DynamicModule, Global, Module } from "@nestjs/common";
import type { Env } from "../env";
import { type Auth, createAuth } from "./auth";
import { AUTH, SessionGuard } from "./session.guard";

@Global()
@Module({})
export class AuthModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AuthModule,
      providers: [{ provide: AUTH, useFactory: (): Auth => createAuth(env) }, SessionGuard],
      exports: [AUTH, SessionGuard],
    };
  }
}
