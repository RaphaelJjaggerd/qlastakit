import { type DynamicModule, Global, Module } from "@nestjs/common";
import type { StorageAdapter } from "@qlastakit/core";
import type { Env } from "../../env";
import { createStorageAdapter } from "./adapter";

export const STORAGE_ADAPTER = Symbol("STORAGE_ADAPTER");

// Global, so any feature module can inject the adapter and hand it to core. Tests pass their
// own adapter (a fake they can put objects into).
@Global()
@Module({})
export class StorageModule {
  static forRoot(env: Env, adapter?: StorageAdapter): DynamicModule {
    return {
      module: StorageModule,
      providers: [{ provide: STORAGE_ADAPTER, useValue: adapter ?? createStorageAdapter(env) }],
      exports: [STORAGE_ADAPTER],
    };
  }
}
