import { type DynamicModule, Global, Module } from "@nestjs/common";
import type { Env } from "../../env";
import { createPaymentsAdapter } from "./adapter";

export const PAYMENTS_ADAPTER = Symbol("PAYMENTS_ADAPTER");

// Global, so any feature module can inject the adapter and hand it to core.
@Global()
@Module({})
export class PaymentsModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: PaymentsModule,
      providers: [{ provide: PAYMENTS_ADAPTER, useValue: createPaymentsAdapter(env) }],
      exports: [PAYMENTS_ADAPTER],
    };
  }
}
