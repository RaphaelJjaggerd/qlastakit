// HTTP layer only: parse the request, call one core function, map the result.
import { Body, Controller, Inject, Post, UseGuards } from "@nestjs/common";
import { ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  type OrgContext,
  SaveUploadResult,
  SignUploadInput,
  SignUploadResult,
} from "@qlastakit/core";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { Org, SessionGuard } from "../../auth/session.guard";
import { UPLOADS, type UploadsService } from "./uploads.providers";

class SignUploadInputDto extends createZodDto(SignUploadInput) {}
class SignUploadResultDto extends createZodDto(SignUploadResult) {}
class SaveUploadResultDto extends createZodDto(SaveUploadResult) {}

@ApiTags("uploads")
@Controller("uploads")
@UseGuards(SessionGuard)
export class UploadsController {
  constructor(@Inject(UPLOADS) private readonly uploads: UploadsService) {}

  @Post("avatar/sign")
  @ApiOperation({ operationId: "signAvatarUpload" })
  @ApiBody({ type: SignUploadInputDto })
  @ZodResponse({
    status: 201,
    description: "A URL to PUT the avatar to",
    type: SignUploadResultDto,
  })
  signAvatar(@Org() ctx: OrgContext, @Body() body: unknown) {
    return this.uploads.signAvatar(ctx, body);
  }

  @Post("avatar/save")
  @ApiOperation({ operationId: "saveAvatarUpload" })
  @ZodResponse({ status: 201, description: "The saved avatar URL", type: SaveUploadResultDto })
  saveAvatar(@Org() ctx: OrgContext) {
    return this.uploads.saveAvatar(ctx);
  }

  @Post("org-logo/sign")
  @ApiOperation({ operationId: "signOrgLogoUpload" })
  @ApiBody({ type: SignUploadInputDto })
  @ZodResponse({ status: 201, description: "A URL to PUT the logo to", type: SignUploadResultDto })
  signOrgLogo(@Org() ctx: OrgContext, @Body() body: unknown) {
    return this.uploads.signOrgLogo(ctx, body);
  }

  @Post("org-logo/save")
  @ApiOperation({ operationId: "saveOrgLogoUpload" })
  @ZodResponse({ status: 201, description: "The saved logo URL", type: SaveUploadResultDto })
  saveOrgLogo(@Org() ctx: OrgContext) {
    return this.uploads.saveOrgLogo(ctx);
  }
}
