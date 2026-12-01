// Stripe webhooks (PRD 3.3): the endpoint verifies and queues, a pg-boss job calls core.
import {
  BadRequestException,
  Controller,
  type DynamicModule,
  Headers,
  HttpCode,
  Inject,
  Injectable,
  Module,
  type OnModuleInit,
  Post,
  Req,
} from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { type PurchaseEvent, recordPurchase } from "@qlastakit/core";
import type { Request } from "express";
import { InvalidWebhook, type PriceIds, parseStripeWebhook } from "../../adapters/payments/webhook";
import { getDb } from "../../db";
import type { Env } from "../../env";
import { jobIdForKey } from "../../jobs/job-id";
import { JobsService } from "../../jobs/jobs.service";

export const STRIPE_EVENT_JOB = "stripe-event";
const WEBHOOK_SECRET = Symbol("STRIPE_WEBHOOK_SECRET");
const PRICE_IDS = Symbol("STRIPE_PRICE_IDS");

@Injectable()
export class WebhooksService implements OnModuleInit {
  constructor(
    @Inject(JobsService) private readonly jobs: JobsService,
    @Inject(WEBHOOK_SECRET) private readonly secret: string | undefined,
    @Inject(PRICE_IDS) private readonly prices: PriceIds,
  ) {}

  onModuleInit(): Promise<void> {
    // The handler throws on a database error, so pg-boss retries the same job.
    return this.jobs.register<PurchaseEvent>(STRIPE_EVENT_JOB, (event) =>
      recordPurchase(getDb(), event),
    );
  }

  // Verifies, then queues. The job id comes from Stripe's event id, so a redelivered event
  // queues nothing. Returns whether a job was queued.
  async receive(rawBody: unknown, signature: string | undefined): Promise<boolean> {
    let parsed;
    try {
      parsed = parseStripeWebhook(rawBody, signature, this.secret, this.prices);
    } catch (err) {
      if (err instanceof InvalidWebhook) throw new BadRequestException(err.message);
      throw err;
    }
    if (!parsed.purchase) return false;
    await this.jobs.send(STRIPE_EVENT_JOB, parsed.purchase, {
      id: jobIdForKey(`stripe-event:${parsed.eventId}`),
    });
    return true;
  }
}

// Left out of the OpenAPI spec: Stripe calls it, no generated client does.
@ApiExcludeController()
@Controller("webhooks")
class WebhooksController {
  constructor(@Inject(WebhooksService) private readonly webhooks: WebhooksService) {}

  @Post("stripe")
  @HttpCode(200)
  async stripe(@Req() req: Request, @Headers("stripe-signature") signature: string | undefined) {
    return { received: await this.webhooks.receive(req.body, signature) };
  }
}

@Module({})
export class WebhooksModule {
  static forRoot(
    env: Pick<
      Env,
      | "STRIPE_WEBHOOK_SECRET"
      | "STRIPE_PRICE_PRO_MONTHLY"
      | "STRIPE_PRICE_PRO_YEARLY"
      | "STRIPE_PRICE_ONE_TIME"
    >,
  ): DynamicModule {
    return {
      module: WebhooksModule,
      controllers: [WebhooksController],
      providers: [
        WebhooksService,
        { provide: WEBHOOK_SECRET, useValue: env.STRIPE_WEBHOOK_SECRET },
        {
          provide: PRICE_IDS,
          useValue: {
            pro_monthly: env.STRIPE_PRICE_PRO_MONTHLY,
            pro_yearly: env.STRIPE_PRICE_PRO_YEARLY,
            one_time: env.STRIPE_PRICE_ONE_TIME,
          } satisfies PriceIds,
        },
      ],
    };
  }
}
