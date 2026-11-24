import { type DynamicModule, Global, Module } from "@nestjs/common";
import type { Env } from "../env";
import { ENV, JobsService } from "./jobs.service";

// Global, so any feature module can inject JobsService and register its jobs.
@Global()
@Module({})
export class JobsModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: JobsModule,
      providers: [{ provide: ENV, useValue: env }, JobsService],
      exports: [JobsService],
    };
  }
}
