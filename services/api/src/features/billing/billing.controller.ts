// HTTP layer only: parse the request, call one core function, map the result.
import { Body, Controller, Get, Inject, Post, UseGuards } from "@nestjs/common";
import { ApiBody, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Billing, CheckoutInput, CheckoutResult, type OrgContext } from "@qlastakit/core";
import { createZodDto, ZodResponse } from "nestjs-zod";
import { Org, SessionGuard } from "../../auth/session.guard";
import { BILLING, type BillingService } from "./billing.providers";

class BillingDto extends createZodDto(Billing) {}
class CheckoutInputDto extends createZodDto(CheckoutInput) {}
class CheckoutResultDto extends createZodDto(CheckoutResult) {}

@ApiTags("billing")
@Controller("billing")
@UseGuards(SessionGuard)
export class BillingController {
  constructor(@Inject(BILLING) private readonly billing: BillingService) {}

  @Get()
  @ApiOperation({ operationId: "getBilling" })
  @ZodResponse({ status: 200, description: "Plans, current plan and purchases", type: BillingDto })
  get(@Org() ctx: OrgContext) {
    return this.billing.get(ctx);
  }

  @Post("checkout")
  @ApiOperation({ operationId: "createCheckout" })
  @ApiBody({ type: CheckoutInputDto })
  @ZodResponse({ status: 201, description: "Where to send the buyer", type: CheckoutResultDto })
  checkout(@Org() ctx: OrgContext, @Body() body: unknown) {
    // Core validates the input and checks the role; it throws the coded errors itself.
    return this.billing.checkout(ctx, body);
  }

  @Post("portal")
  @ApiOperation({ operationId: "createPortal" })
  @ZodResponse({
    status: 201,
    description: "Where to manage the subscription",
    type: CheckoutResultDto,
  })
  portal(@Org() ctx: OrgContext) {
    return this.billing.portal(ctx);
  }
}
