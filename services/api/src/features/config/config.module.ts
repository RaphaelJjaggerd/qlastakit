import { type DynamicModule, Module } from "@nestjs/common";
import { isGoogleOn } from "../../auth/auth";
import type { Env } from "../../env";
import { ConfigController, GOOGLE_SIGN_IN } from "./config.controller";

@Module({})
export class ConfigModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: ConfigModule,
      controllers: [ConfigController],
      providers: [{ provide: GOOGLE_SIGN_IN, useValue: isGoogleOn(env) }],
    };
  }
}
