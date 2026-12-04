// The payments adapters (PRD 2.4): `fake` (no network, the default in dev, tests and CI) and
// `stripe`. They implement core's PaymentsAdapter. Redirect URLs are built here from the app's
// public origin, never taken from a request, so a buyer cannot be sent to a chosen site.
import type { PaymentsAdapter, PlanId } from "@qlastakit/core";
import Stripe from "stripe";
import type { Env } from "../../env";

// Pinned (the SDK's own default for the installed version) so an account-level API upgrade
// cannot change response shapes under us.
const STRIPE_API_VERSION = "2026-11-18.endive";

export function createFakePaymentsAdapter(options: { appUrl: string }): PaymentsAdapter {
  return {
    async createCustomer({ organizationId }) {
      return { customerId: `cus_fake_${organizationId}` };
    },
    async createCheckout({ planId }) {
      return { url: `${options.appUrl}/settings/billing?fake_checkout=${planId}` };
    },
    async createPortal() {
      return { url: `${options.appUrl}/settings/billing?fake_portal=1` };
    },
  };
}

type StripeClient = Pick<Stripe, "customers" | "checkout" | "billingPortal">;

export function createStripePaymentsAdapter(options: {
  client: StripeClient;
  appUrl: string;
  prices: Record<PlanId, string>;
}): PaymentsAdapter {
  const { client, appUrl, prices } = options;
  return {
    async createCustomer({ organizationId, name }) {
      // The idempotency key makes two racing first checkouts of one org share a customer.
      const customer = await client.customers.create(
        { name, metadata: { organizationId } },
        { idempotencyKey: `customer-${organizationId}` },
      );
      return { customerId: customer.id };
    },
    async createCheckout({ organizationId, customerId, planId }) {
      const metadata = { organizationId, planId };
      const subscription = planId !== "one_time";
      const session = await client.checkout.sessions.create({
        mode: subscription ? "subscription" : "payment",
        customer: customerId,
        client_reference_id: organizationId,
        line_items: [{ price: prices[planId], quantity: 1 }],
        success_url: `${appUrl}/settings/billing?checkout=success`,
        cancel_url: `${appUrl}/settings/billing?checkout=cancelled`,
        metadata,
        ...(subscription ? { subscription_data: { metadata } } : {}),
      });
      if (!session.url) throw new Error("Stripe returned a checkout session with no URL");
      return { url: session.url };
    },
    // billingPortal.sessions.create({ customer, return_url }): from the installed stripe
    // types, not the Stripe docs (not fetched).
    async createPortal({ customerId }) {
      const session = await client.billingPortal.sessions.create({
        customer: customerId,
        return_url: `${appUrl}/settings/billing`,
      });
      return { url: session.url };
    },
  };
}

export function createPaymentsAdapter(
  env: Pick<
    Env,
    | "PAYMENTS_ADAPTER"
    | "BETTER_AUTH_URL"
    | "STRIPE_SECRET_KEY"
    | "STRIPE_PRICE_PRO_MONTHLY"
    | "STRIPE_PRICE_PRO_YEARLY"
    | "STRIPE_PRICE_ONE_TIME"
  >,
): PaymentsAdapter {
  const appUrl = env.BETTER_AUTH_URL.replace(/\/$/, "");
  if (env.PAYMENTS_ADAPTER === "stripe") {
    // loadEnv guarantees the key and every price when the adapter is selected.
    return createStripePaymentsAdapter({
      client: new Stripe(env.STRIPE_SECRET_KEY!, { apiVersion: STRIPE_API_VERSION }),
      appUrl,
      prices: {
        pro_monthly: env.STRIPE_PRICE_PRO_MONTHLY!,
        pro_yearly: env.STRIPE_PRICE_PRO_YEARLY!,
        one_time: env.STRIPE_PRICE_ONE_TIME!,
      },
    });
  }
  return createFakePaymentsAdapter({ appUrl });
}
