// The payments interface (PRD 2.4). Core holds only this; the adapters (Stripe, fake) live in
// the API. Plain args in, plain data out: the adapter builds provider requests, the redirect
// URLs and the price lookup itself, so a caller can never choose where the buyer lands.
import type { PlanId } from "./schema";

export interface PaymentsAdapter {
  /** Creates the provider's customer for an org. Calling twice for one org returns the same id. */
  createCustomer(input: { organizationId: string; name: string }): Promise<{ customerId: string }>;
  /** Starts a hosted checkout for a plan and returns the URL to send the buyer to. */
  createCheckout(input: {
    organizationId: string;
    customerId: string;
    planId: PlanId;
  }): Promise<{ url: string }>;
  /** Opens the provider's hosted customer portal (switch interval, cancel) and returns its URL. */
  createPortal(input: { customerId: string }): Promise<{ url: string }>;
}
