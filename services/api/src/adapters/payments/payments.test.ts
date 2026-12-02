import { describe, expect, it, vi } from "vitest";
import { loadEnv } from "../../env";
import { testEnv } from "../../../test/urls";
import { createFakePaymentsAdapter, createStripePaymentsAdapter } from "./adapter";

const prices = { pro_monthly: "price_m", pro_yearly: "price_y", one_time: "price_o" };

function stripeStub() {
  const customersCreate = vi.fn(async () => ({ id: "cus_1" }));
  const sessionsCreate = vi.fn(async () => ({ url: "https://checkout.stripe.test/s" }));
  const adapter = createStripePaymentsAdapter({
    client: {
      customers: { create: customersCreate },
      checkout: { sessions: { create: sessionsCreate } },
    } as never,
    appUrl: "https://app.test",
    prices,
  });
  return { adapter, customersCreate, sessionsCreate };
}

describe("stripe adapter", () => {
  it("creates the customer with an idempotency key per org", async () => {
    const { adapter, customersCreate } = stripeStub();
    expect(await adapter.createCustomer({ organizationId: "org1", name: "Acme" })).toEqual({
      customerId: "cus_1",
    });
    expect(customersCreate).toHaveBeenCalledWith(
      { name: "Acme", metadata: { organizationId: "org1" } },
      { idempotencyKey: "customer-org1" },
    );
  });

  it("builds a subscription session from env price ids and its own redirect urls", async () => {
    const { adapter, sessionsCreate } = stripeStub();
    const out = await adapter.createCheckout({
      organizationId: "org1",
      customerId: "cus_1",
      planId: "pro_yearly",
    });
    expect(out.url).toBe("https://checkout.stripe.test/s");
    expect(sessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "subscription",
        customer: "cus_1",
        line_items: [{ price: "price_y", quantity: 1 }],
        success_url: "https://app.test/settings/billing?checkout=success",
        metadata: { organizationId: "org1", planId: "pro_yearly" },
        subscription_data: { metadata: { organizationId: "org1", planId: "pro_yearly" } },
      }),
    );
  });

  it("opens the portal for the customer with its own return url", async () => {
    const portalCreate = vi.fn(async () => ({ url: "https://portal.stripe.test/p" }));
    const adapter = createStripePaymentsAdapter({
      client: { billingPortal: { sessions: { create: portalCreate } } } as never,
      appUrl: "https://app.test",
      prices,
    });
    expect(await adapter.createPortal({ customerId: "cus_1" })).toEqual({
      url: "https://portal.stripe.test/p",
    });
    expect(portalCreate).toHaveBeenCalledWith({
      customer: "cus_1",
      return_url: "https://app.test/settings/billing",
    });
  });

  it("uses payment mode for the one-time product", async () => {
    const { adapter, sessionsCreate } = stripeStub();
    await adapter.createCheckout({ organizationId: "o", customerId: "c", planId: "one_time" });
    const arg = (sessionsCreate.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(arg.mode).toBe("payment");
    expect(arg).not.toHaveProperty("subscription_data");
  });
});

describe("fake adapter", () => {
  it("makes no network call and returns a url under the app origin", async () => {
    const fake = createFakePaymentsAdapter({ appUrl: "https://app.test" });
    expect((await fake.createCustomer({ organizationId: "o", name: "n" })).customerId).toBe(
      "cus_fake_o",
    );
    expect(
      (await fake.createCheckout({ organizationId: "o", customerId: "c", planId: "one_time" })).url,
    ).toMatch(/^https:\/\/app\.test\//);
  });
});

describe("payments env", () => {
  const base = testEnv();
  it("boots from the .env.example values alone, on the fake adapter", () => {
    expect(loadEnv(base).PAYMENTS_ADAPTER).toBe("fake");
  });
  it("requires the key and every price id when stripe is selected", () => {
    expect(() => loadEnv({ ...base, PAYMENTS_ADAPTER: "stripe" })).toThrow(/STRIPE_SECRET_KEY/);
    expect(() => loadEnv({ ...base, PAYMENTS_ADAPTER: "stripe" })).toThrow(/STRIPE_WEBHOOK_SECRET/);
    expect(() =>
      loadEnv({ ...base, PAYMENTS_ADAPTER: "stripe", STRIPE_SECRET_KEY: "sk_test_x" }),
    ).toThrow(/STRIPE_PRICE_PRO_MONTHLY/);
    expect(
      loadEnv({
        ...base,
        PAYMENTS_ADAPTER: "stripe",
        STRIPE_SECRET_KEY: "sk_test_x",
        STRIPE_PRICE_PRO_MONTHLY: "p1",
        STRIPE_PRICE_PRO_YEARLY: "p2",
        STRIPE_PRICE_ONE_TIME: "p3",
        STRIPE_WEBHOOK_SECRET: "whsec_x",
      }).PAYMENTS_ADAPTER,
    ).toBe("stripe");
  });
  it("refuses the fake adapter in production", () => {
    const prod = {
      ...base,
      NODE_ENV: "production",
      EMAIL_ADAPTER: "resend",
      EMAIL_FROM: "a@b.c",
      RESEND_API_KEY: "k",
    };
    expect(() => loadEnv(prod)).toThrow(/PAYMENTS_ADAPTER/);
  });
});
