// Payments logic (PRD 2.4). Plain functions: the database, the adapter and the org context
// come in as arguments.
import { organization, purchases, stripeCustomers, type Db } from "@qlastakit/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { CodedError } from "../errors";
import { requireOrgRole, type OrgContext, type Role } from "../org";
import type { PaymentsAdapter } from "./adapter";
import {
  type Billing,
  CheckoutInput,
  type CheckoutResult,
  PLANS,
  PurchaseEvent,
  type Purchase,
} from "./schema";

// Stripe statuses that count as Pro (PRD 2.4).
const PRO_STATUSES = ["active", "trialing", "past_due"];

// Billing is for owners and admins (PRD 2.3); a member uses the product.
const BILLING_ROLES: readonly Role[] = ["owner", "admin"];

async function hasProSubscription(db: Db, orgId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: purchases.id })
    .from(purchases)
    .where(
      and(
        eq(purchases.organizationId, orgId),
        eq(purchases.kind, "subscription"),
        inArray(purchases.status, PRO_STATUSES),
      ),
    )
    .limit(1);
  return row !== undefined;
}

async function planOf(db: Db, orgId: string): Promise<"free" | "pro"> {
  return (await hasProSubscription(db, orgId)) ? "pro" : "free";
}

/** The org's current plan: Pro while a subscription is active, trialing or past due. v1 gates nothing with it. */
export async function currentPlan(db: Db, ctx: OrgContext): Promise<"free" | "pro"> {
  const { orgId } = await requireOrgRole(db, ctx);
  return planOf(db, orgId);
}

function toPurchase(row: typeof purchases.$inferSelect): Purchase {
  return {
    id: row.id,
    kind: row.kind,
    planId: row.planId,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Plans, the org's current plan and every purchase row, newest first. Owners and admins only (PRD 2.3). */
export async function getBilling(db: Db, ctx: OrgContext): Promise<Billing> {
  const { orgId } = await requireOrgRole(db, ctx, BILLING_ROLES);
  const rows = await db
    .select()
    .from(purchases)
    .where(eq(purchases.organizationId, orgId))
    .orderBy(desc(purchases.createdAt));
  return {
    currentPlan: await planOf(db, orgId),
    plans: [...PLANS],
    purchases: rows.map(toPurchase),
  };
}

// One customer per org, created on first checkout. The row is inserted with ON CONFLICT DO
// NOTHING and read back, so two racing checkouts end with the same row; the adapter's
// createCustomer is idempotent per org, so both get the same provider customer.
async function customerFor(db: Db, adapter: PaymentsAdapter, orgId: string): Promise<string> {
  const [existing] = await db
    .select({ id: stripeCustomers.stripeCustomerId })
    .from(stripeCustomers)
    .where(eq(stripeCustomers.organizationId, orgId))
    .limit(1);
  if (existing) return existing.id;
  const [org] = await db
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, orgId))
    .limit(1);
  const { customerId } = await adapter.createCustomer({
    organizationId: orgId,
    name: org?.name ?? orgId,
  });
  await db
    .insert(stripeCustomers)
    .values({ organizationId: orgId, stripeCustomerId: customerId })
    .onConflictDoNothing();
  const [row] = await db
    .select({ id: stripeCustomers.stripeCustomerId })
    .from(stripeCustomers)
    .where(eq(stripeCustomers.organizationId, orgId))
    .limit(1);
  if (!row) throw new Error("stripe customer row missing after insert");
  return row.id;
}

/** Starts a checkout for the active org. Owners and admins only. */
export async function createCheckout(
  db: Db,
  adapter: PaymentsAdapter,
  ctx: OrgContext,
  input: unknown,
): Promise<CheckoutResult> {
  const parsed = CheckoutInput.safeParse(input);
  if (!parsed.success) throw new CodedError("validation_error", "Invalid checkout request");
  const { orgId } = await requireOrgRole(db, ctx, BILLING_ROLES);
  const plan = PLANS.find((p) => p.id === parsed.data.planId);
  if (!plan) throw new CodedError("validation_error", "Unknown plan");
  // Only Pro is refused when already subscribed; the one-time product can be bought again.
  if (plan.kind === "subscription" && (await hasProSubscription(db, orgId))) {
    throw new CodedError("already_subscribed", "This organization already has an active Pro plan");
  }
  const customerId = await customerFor(db, adapter, orgId);
  return adapter.createCheckout({ organizationId: orgId, customerId, planId: plan.id });
}

/** Opens the customer portal for the active org. Owners and admins only; needs a customer from an earlier checkout. */
export async function createPortal(
  db: Db,
  adapter: PaymentsAdapter,
  ctx: OrgContext,
): Promise<CheckoutResult> {
  const { orgId } = await requireOrgRole(db, ctx, BILLING_ROLES);
  const [existing] = await db
    .select({ id: stripeCustomers.stripeCustomerId })
    .from(stripeCustomers)
    .where(eq(stripeCustomers.organizationId, orgId))
    .limit(1);
  if (!existing) throw new CodedError("not_found", "This organization has no billing account yet");
  return adapter.createPortal({ customerId: existing.id });
}

/**
 * Records a completed one-time checkout or a subscription change. Idempotent: a one-time
 * purchase is keyed by its checkout session id, a subscription by its subscription id, so
 * the same event twice changes nothing (and a subscription event updates the one row).
 */
export async function recordPurchase(db: Db, event: unknown): Promise<void> {
  const parsed = PurchaseEvent.safeParse(event);
  if (!parsed.success) throw new CodedError("validation_error", "Invalid purchase event");
  const e = parsed.data;
  if (e.kind === "one_time") {
    await db
      .insert(purchases)
      .values({
        organizationId: e.organizationId,
        kind: "one_time",
        planId: e.planId,
        checkoutSessionId: e.checkoutSessionId,
      })
      .onConflictDoNothing({ target: purchases.checkoutSessionId });
    return;
  }
  await db
    .insert(purchases)
    .values({
      organizationId: e.organizationId,
      kind: "subscription",
      planId: e.planId,
      status: e.status,
      subscriptionId: e.subscriptionId,
    })
    .onConflictDoUpdate({
      target: purchases.subscriptionId,
      // organization_id is never rewritten: a subscription belongs to the org that bought it.
      set: { planId: e.planId, status: e.status, updatedAt: new Date() },
    });
}
