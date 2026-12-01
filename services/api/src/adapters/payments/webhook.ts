// Stripe webhook parsing (PRD 3.3): verify the signature, then turn the event into the plain
// `PurchaseEvent` core records. Everything else is ignored (null), so Stripe gets a 200 and
// does not retry events we do not use.
import { PlanId, PurchaseEvent, SubscriptionStatus } from "@qlastakit/core";
import Stripe from "stripe";

export class InvalidWebhook extends Error {}

// webhooks.constructEvent is local (HMAC); the key is never used to call Stripe.
const verifier = new Stripe("sk_webhook_verify_only");

export type ParsedWebhook = {
  // Stripe's event id; the job id derives from it, so a redelivery queues nothing new.
  eventId: string;
  purchase: PurchaseEvent | null;
};

function orgAndPlan(metadata: Stripe.Metadata | null | undefined) {
  const organizationId = metadata?.organizationId;
  const planId = PlanId.safeParse(metadata?.planId);
  return organizationId && planId.success ? { organizationId, planId: planId.data } : null;
}

/** Verifies the signature over the raw body and maps the event. Throws InvalidWebhook if unsigned or wrong. */
export function parseStripeWebhook(
  rawBody: unknown,
  signature: string | undefined,
  secret: string | undefined,
): ParsedWebhook {
  if (!secret || !signature || !Buffer.isBuffer(rawBody)) {
    throw new InvalidWebhook("Missing signature or webhook secret");
  }
  let event: Stripe.Event;
  try {
    event = verifier.webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    throw new InvalidWebhook("Invalid signature");
  }
  return { eventId: event.id, purchase: toPurchase(event) };
}

function toPurchase(event: Stripe.Event): PurchaseEvent | null {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      // A subscription checkout is recorded from its customer.subscription.* events.
      if (session.mode !== "payment" || session.payment_status !== "paid") return null;
      const meta = orgAndPlan(session.metadata);
      if (!meta || meta.planId !== "one_time") return null;
      return {
        kind: "one_time",
        organizationId: meta.organizationId,
        planId: "one_time",
        checkoutSessionId: session.id,
      };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object;
      const meta = orgAndPlan(sub.metadata);
      const status = SubscriptionStatus.safeParse(sub.status);
      // A subscription not started by our checkout carries no metadata; ignore it.
      if (!meta || meta.planId === "one_time" || !status.success) return null;
      return {
        kind: "subscription",
        organizationId: meta.organizationId,
        planId: meta.planId,
        subscriptionId: sub.id,
        status: status.data,
      };
    }
    default:
      return null;
  }
}
