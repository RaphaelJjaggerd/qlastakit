// Plans, the current plan, the customer portal and one row per purchase (PRD 2.4). Plans come
// from the billing endpoint; the buy and portal buttons send the browser to the hosted page.
import {
  createCheckoutMutation,
  createPortalMutation,
  getBillingOptions,
} from "@qlastakit/api-client";
import { Button } from "@qlastakit/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

function formatPrice(amount: number, currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency }).format(amount / 100);
}

export function BillingPage() {
  const { t } = useTranslation();
  const billing = useQuery(getBillingOptions());
  const checkout = useMutation({
    ...createCheckoutMutation(),
    onSuccess: ({ url }) => window.location.assign(url),
  });
  const portal = useMutation({
    ...createPortalMutation(),
    onSuccess: ({ url }) => window.location.assign(url),
  });
  // Rendered only after the billing query resolves (client side), so window exists then.
  const result = billing.data ? new URLSearchParams(window.location.search).get("checkout") : null;

  if (billing.isError || checkout.isError || portal.isError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {t("billing.error")}
      </p>
    );
  }
  if (!billing.data) return null;
  const { currentPlan, plans, purchases } = billing.data;
  const isPro = currentPlan === "pro";
  const hasSubscription = purchases.some((p) => p.kind === "subscription");

  const priceLabel = (p: (typeof plans)[number]) => {
    const price = formatPrice(p.amount, p.currency);
    if (p.interval === "month") return t("billing.perMonth", { price });
    if (p.interval === "year") return t("billing.perYear", { price });
    return t("billing.once", { price });
  };

  return (
    <div className="max-w-xl space-y-8">
      {result === "success" && <p role="status">{t("billing.checkoutSuccess")}</p>}
      {result === "cancelled" && <p role="status">{t("billing.checkoutCancelled")}</p>}

      <section className="space-y-2">
        <h2 className="text-lg font-medium">{t("billing.currentPlan")}</h2>
        <p>{t(isPro ? "billing.plan.pro" : "billing.plan.free")}</p>
        {hasSubscription && (
          <Button variant="outline" disabled={portal.isPending} onClick={() => portal.mutate({})}>
            {t("billing.manage")}
          </Button>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{t("billing.plans")}</h2>
        <ul className="space-y-2">
          {plans.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-4">
              <span>
                {p.name} · {priceLabel(p)}
              </span>
              {!(isPro && p.kind === "subscription") && (
                <Button
                  disabled={checkout.isPending}
                  onClick={() => checkout.mutate({ body: { planId: p.id } })}
                >
                  {t(p.kind === "subscription" ? "billing.subscribe" : "billing.buy")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{t("billing.purchases")}</h2>
        {purchases.length === 0 ? (
          <p className="text-sm">{t("billing.noPurchases")}</p>
        ) : (
          <ul className="space-y-2">
            {purchases.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-4 text-sm">
                <span>{plans.find((x) => x.id === p.planId)?.name ?? p.planId}</span>
                <span>
                  {p.status
                    ? t("billing.status", { status: p.status })
                    : new Date(p.createdAt).toLocaleDateString("en")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
