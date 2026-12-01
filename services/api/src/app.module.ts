// The root module. Every feature registers its module here, nothing else.
import { type DynamicModule, Module } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import { ZodSerializerInterceptor } from "nestjs-zod";
import { EmailModule } from "./adapters/email/email.module";
import { PaymentsModule } from "./adapters/payments/payments.module";
import { AuthModule } from "./auth/auth.module";
import type { Env } from "./env";
import { ErrorsFilter } from "./errors.filter";
import { BillingModule } from "./features/billing/billing.module";
import { HealthModule } from "./features/health/health.module";
import { NotesModule } from "./features/notes/notes.module";
import { WebhooksModule } from "./features/webhooks/webhooks.module";
import { JobsModule } from "./jobs/jobs.module";

@Module({
  imports: [HealthModule, NotesModule, BillingModule],
  providers: [
    { provide: APP_FILTER, useClass: ErrorsFilter },
    { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
  ],
})
export class AppModule {
  // The validated env is passed in, so modules that need it take it from here.
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [
        AuthModule.forRoot(env),
        JobsModule.forRoot(env),
        EmailModule.forRoot(env),
        PaymentsModule.forRoot(env),
        WebhooksModule.forRoot(env),
      ],
    };
  }
}
