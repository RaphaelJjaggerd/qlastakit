import type { Db } from "@qlastakit/db";
import { describe, expect, it } from "vitest";
import { CodedError } from "../errors";
import type { PaymentsAdapter } from "./adapter";
import { CheckoutInput, PLANS } from "./schema";
import { createCheckout, recordPurchase } from "./service";

// Validation runs before the database is touched, so a stub that throws is enough.
const db = new Proxy(
  {},
  {
    get: () => {
      throw new Error("db must not be reached");
    },
  },
) as Db;
const adapter: PaymentsAdapter = {
  createCustomer: () => Promise.reject(new Error("adapter must not be reached")),
  createCheckout: () => Promise.reject(new Error("adapter must not be reached")),
  createPortal: () => Promise.reject(new Error("adapter must not be reached")),
};
const code = async (p: Promise<unknown>) => ((await p.catch((e: unknown) => e)) as CodedError).code;

describe("createCheckout", () => {
  it.each([{}, { planId: "enterprise" }, null, "pro_monthly"])(
    "rejects bad input %j with validation_error",
    async (input) => {
      expect(await code(createCheckout(db, adapter, { userId: "u", orgId: "o" }, input))).toBe(
        "validation_error",
      );
    },
  );
});

describe("CheckoutInput", () => {
  it("drops a successUrl: the redirect URL never comes from the request", () => {
    const parsed = CheckoutInput.parse({ planId: "pro_monthly", successUrl: "https://evil.test" });
    expect(parsed).toEqual({ planId: "pro_monthly" });
  });
});

describe("recordPurchase", () => {
  const org = "11111111-1111-4111-8111-111111111111";
  it.each([
    {},
    { kind: "one_time", organizationId: org, planId: "one_time" },
    { kind: "one_time", organizationId: org, planId: "pro_monthly", checkoutSessionId: "" },
    { kind: "subscription", organizationId: org, planId: "pro_monthly", subscriptionId: "sub_1" },
    {
      kind: "subscription",
      organizationId: org,
      planId: "pro_monthly",
      subscriptionId: "sub_1",
      status: "bogus",
    },
    { kind: "one_time", organizationId: "not-a-uuid", planId: "one_time", checkoutSessionId: "cs" },
    // planId must match the kind.
    {
      kind: "subscription",
      organizationId: org,
      planId: "one_time",
      subscriptionId: "sub_1",
      status: "active",
    },
    { kind: "one_time", organizationId: org, planId: "pro_monthly", checkoutSessionId: "cs_1" },
  ])("rejects bad event %j with validation_error", async (event) => {
    expect(await code(recordPurchase(db, event))).toBe("validation_error");
  });
});

describe("plan config", () => {
  it("has one plan per id, with display amounts", () => {
    expect(PLANS.map((p) => p.id)).toEqual(["pro_monthly", "pro_yearly", "one_time"]);
    for (const p of PLANS) expect(p.amount).toBeGreaterThan(0);
  });
});
