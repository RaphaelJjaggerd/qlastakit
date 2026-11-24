import { type DynamicModule, Global, Logger, Module } from "@nestjs/common";
import type { Env } from "../../env";
import { createEmailAdapter } from "./adapter";
import { EMAIL_ADAPTER, EmailService } from "./email.service";

// Global, so any feature module can inject EmailService (and pass `sendEmail` to core).
@Global()
@Module({})
export class EmailModule {
  static forRoot(env: Env): DynamicModule {
    const log = new Logger("email");
    return {
      module: EmailModule,
      providers: [
        { provide: EMAIL_ADAPTER, useValue: createEmailAdapter(env, (line) => log.log(line)) },
        EmailService,
      ],
      exports: [EmailService],
    };
  }
}
