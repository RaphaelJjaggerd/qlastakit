import { type DynamicModule, Global, Logger, Module } from "@nestjs/common";
import type { Env } from "../env";
import { EmailService } from "../adapters/email/email.service";
import { type Auth, createAuth } from "./auth";
import { AUTH, SessionGuard } from "./session.guard";

// EmailModule is global, so the email service is injectable here without an import.
@Global()
@Module({})
export class AuthModule {
  static forRoot(env: Env): DynamicModule {
    const log = new Logger("auth");
    return {
      module: AuthModule,
      providers: [
        {
          provide: AUTH,
          inject: [EmailService],
          useFactory: (email: EmailService): Auth =>
            createAuth(env, {
              sendEmail: email.sendEmail,
              log: (m) => log.error(m),
              warn: (m) => log.warn(m),
            }),
        },
        SessionGuard,
      ],
      exports: [AUTH, SessionGuard],
    };
  }
}
