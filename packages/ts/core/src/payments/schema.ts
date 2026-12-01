// Plans and payment shapes (PRD 2.4). The plan config is a typed list here; Stripe price IDs
// stay in env vars, read by the Stripe adapter. Amounts are display values in minor units.
import { z } from "zod";

export const PlanId = z.enum(["pro_monthly", "pro_yearly", "one_time"]).meta({ id: "PlanId" });
export type PlanId = z.infer<typeof PlanId>;

export const Plan = z
  .object({
    id: PlanId,
    name: z.string(),
    kind: z.enum(["subscription", "one_time"]),
    interval: z.enum(["month", "year"]).nullable(),
    amount: z.number().int(),
    currency: z.string(),
  })
  .meta({ id: "Plan" });
export type Plan = z.infer<typeof Plan>;

export const PLANS: readonly Plan[] = [
  {
    id: "pro_monthly",
    name: "Pro",
    kind: "subscription",
    interval: "month",
    amount: 1500,
    currency: "usd",
  },
  {
    id: "pro_yearly",
    name: "Pro",
    kind: "subscription",
    interval: "year",
    amount: 15000,
    currency: "usd",
  },
  {
    id: "one_time",
    name: "Extra pack",
    kind: "one_time",
    interval: null,
    amount: 4900,
    currency: "usd",
  },
];

export const CheckoutInput = z.object({ planId: PlanId }).meta({ id: "CheckoutInput" });
export type CheckoutInput = z.input<typeof CheckoutInput>;

export const CheckoutResult = z.object({ url: z.string() }).meta({ id: "CheckoutResult" });
export type CheckoutResult = z.infer<typeof CheckoutResult>;

// Stripe's subscription statuses.
export const SubscriptionStatus = z.enum([
  "incomplete",
  "incomplete_expired",
  "trialing",
  "active",
  "past_due",
  "canceled",
  "unpaid",
  "paused",
]);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatus>;

export const Purchase = z
  .object({
    id: z.string().uuid(),
    kind: z.enum(["subscription", "one_time"]),
    planId: z.string(),
    status: z.string().nullable(),
    createdAt: z.string().datetime(),
  })
  .meta({ id: "Purchase" });
export type Purchase = z.infer<typeof Purchase>;

export const Billing = z
  .object({
    currentPlan: z.enum(["free", "pro"]),
    plans: z.array(Plan),
    purchases: z.array(Purchase),
  })
  .meta({ id: "Billing" });
export type Billing = z.infer<typeof Billing>;

/** What the webhook jobs (3.1b) and the tests hand to `recordPurchase`. */
export const PurchaseEvent = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("one_time"),
    organizationId: z.string().uuid(),
    planId: z.literal("one_time"),
    checkoutSessionId: z.string().min(1),
  }),
  z.object({
    kind: z.literal("subscription"),
    organizationId: z.string().uuid(),
    planId: z.enum(["pro_monthly", "pro_yearly"]),
    subscriptionId: z.string().min(1),
    status: SubscriptionStatus,
  }),
]);
export type PurchaseEvent = z.input<typeof PurchaseEvent>;
