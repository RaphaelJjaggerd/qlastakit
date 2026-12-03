import { type DynamicModule, Global, Module } from "@nestjs/common";
import type { Env } from "../../env";
import { createAiModel } from "./adapter";

export const AI_MODEL = Symbol("AI_MODEL");

// Global, like the other adapters, so the chat feature can inject the model.
@Global()
@Module({})
export class AiModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AiModule,
      providers: [{ provide: AI_MODEL, useValue: createAiModel(env) }],
      exports: [AI_MODEL],
    };
  }
}
