// What the web app may know about this deploy before anyone signs in. Public, no secrets:
// only which optional sign-in methods are on.
import { Controller, Get, Inject } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { z } from "zod";

export const GOOGLE_SIGN_IN = Symbol("GOOGLE_SIGN_IN");

class PublicConfigDto extends createZodDto(
  z.object({ googleSignIn: z.boolean() }).meta({ id: "PublicConfig" }),
) {}

@ApiTags("system")
@Controller("config")
export class ConfigController {
  constructor(@Inject(GOOGLE_SIGN_IN) private readonly googleSignIn: boolean) {}

  @Get()
  @ApiOperation({ operationId: "getPublicConfig" })
  @ZodResponse({ status: 200, description: "Public deploy settings", type: PublicConfigDto })
  get() {
    return { googleSignIn: this.googleSignIn };
  }
}
