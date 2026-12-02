// Binds the database and the payments adapter into core's billing functions. The controller
// sees the result through BILLING and never touches the db.
import {
  type Billing,
  type CheckoutResult,
  createCheckout,
  createPortal,
  getBilling,
  type OrgContext,
  type PaymentsAdapter,
} from "@qlastakit/core";
import { PAYMENTS_ADAPTER } from "../../adapters/payments/payments.module";
import { getDb } from "../../db";

export const BILLING = Symbol("BILLING");

export interface BillingService {
  get(ctx: OrgContext): Promise<Billing>;
  checkout(ctx: OrgContext, input: unknown): Promise<CheckoutResult>;
  portal(ctx: OrgContext): Promise<CheckoutResult>;
}

export const billingProvider = {
  provide: BILLING,
  inject: [PAYMENTS_ADAPTER],
  // getDb() runs per call, so building the app (and the spec export) needs no database.
  useFactory: (adapter: PaymentsAdapter): BillingService => ({
    get: (ctx) => getBilling(getDb(), ctx),
    checkout: (ctx, input) => createCheckout(getDb(), adapter, ctx, input),
    portal: (ctx) => createPortal(getDb(), adapter, ctx),
  }),
};
