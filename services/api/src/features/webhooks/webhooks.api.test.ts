// Stripe webhooks (PRD 3.3): signed fixtures posted to the real endpoint. The job runs in the
// app's own worker, so tests wait for the rows. Signing is Stripe's documented scheme
// (`t=<unix>,v1=<HMAC-SHA256 of "<t>.<payload>">`), done here with node:crypto.
import { createHmac, randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOrg, postAuthed, signUpUser } from "../../../test/auth";
import { startApp } from "../../../test/harness";
import { testUrl } from "../../../test/urls";
import { waitFor } from "../../../test/wait";
import { createApp } from "../../app";
import { loadEnv } from "../../env";
import { jobIdForKey } from "../../jobs/job-id";

const SECRET = "whsec_test_secret_for_webhook_tests";
const PRICE_MONTHLY = "price_test_monthly";
const PRICE_YEARLY = "price_test_yearly";
let app: Awaited<ReturnType<typeof startApp>>;
const sql = postgres(testUrl, { max: 1, onnotice: () => {} });

function sign(payload: string, secret: string) {
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

beforeAll(async () => {
  app = await startApp({
    env: loadEnv({
      ...process.env,
      STRIPE_WEBHOOK_SECRET: SECRET,
      STRIPE_PRICE_PRO_MONTHLY: PRICE_MONTHLY,
      STRIPE_PRICE_PRO_YEARLY: PRICE_YEARLY,
    }),
  });
});
afterAll(async () => {
  await app.close();
  await sql.end();
});

function post(payload: string, header?: string) {
  return fetch(`${app.baseUrl}/webhooks/stripe`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(header ? { "stripe-signature": header } : {}),
    },
    body: payload,
  });
}
// Signs `payload` with the secret and delivers it.
function deliver(event: object, secret = SECRET) {
  const payload = JSON.stringify(event);
  return post(payload, sign(payload, secret));
}

const sessionEvent = (
  id: string,
  orgId: string,
  extra: object = {},
  type = "checkout.session.completed",
) => ({
  id: `evt_${id}`,
  object: "event",
  type,
  data: {
    object: {
      id: `cs_${id}`,
      object: "checkout.session",
      mode: "payment",
      payment_status: "paid",
      metadata: { organizationId: orgId, planId: "one_time" },
      ...extra,
    },
  },
});
const subEvent = (
  type: string,
  evt: string,
  sub: string,
  orgId: string,
  status: string,
  priceId = PRICE_MONTHLY,
) => ({
  id: `evt_${evt}`,
  object: "event",
  type,
  data: {
    object: {
      id: sub,
      object: "subscription",
      status,
      items: { data: [{ price: { id: priceId } }] },
      // The metadata is what checkout set; the portal never changes it.
      metadata: { organizationId: orgId, planId: "pro_monthly" },
    },
  },
});

async function ownerOfNewOrg(name: string) {
  const { cookie } = await signUpUser(app.baseUrl);
  const org = await createOrg(app.baseUrl, cookie, name);
  const set = await postAuthed(app.baseUrl, cookie, "/auth/organization/set-active", {
    organizationId: org.body.id,
  });
  expect(set.status).toBe(200);
  return { cookie, orgId: org.body.id! };
}

const rowsOf = (orgId: string) =>
  sql<{ kind: string; status: string | null; plan_id: string }[]>`
    select kind, status, plan_id from purchases where organization_id = ${orgId} order by created_at`;
const jobsFor = async (eventId: string) => {
  const [r] = await sql<{ n: number }[]>`
    select count(*)::int as n from pgboss.job
    where name = 'stripe-event' and id = ${jobIdForKey(`stripe-event:${eventId}`)}`;
  return r!.n;
};

describe("signature", () => {
  it("answers 400 to a wrong signature, a missing one and a tampered body, and queues and records nothing", async () => {
    const { orgId } = await ownerOfNewOrg("sig-org");
    const event = sessionEvent(randomUUID(), orgId);
    const payload = JSON.stringify(event);
    expect((await deliver(event, "whsec_someone_else")).status).toBe(400);
    expect((await post(payload)).status).toBe(400);
    expect((await post(payload.replace("paid", "pAid"), sign(payload, SECRET))).status).toBe(400);
    // The refusals are checked before anything else is delivered: a refused delivery that had
    // queued its job would show here, and the job would write the row.
    expect(await jobsFor(event.id)).toBe(0);
    expect(await rowsOf(orgId)).toHaveLength(0);
    // The same event, signed, is accepted: the refusals were only about the signature.
    expect((await deliver(event)).status).toBe(200);
    expect(await jobsFor(event.id)).toBe(1);
    await waitFor(async () => (await rowsOf(orgId)).length === 1);
  });
});

describe("one-time purchases", () => {
  it("records a completed checkout once however often the same event is delivered", async () => {
    const { orgId } = await ownerOfNewOrg("once-org");
    const event = sessionEvent(randomUUID(), orgId);
    expect((await deliver(event)).status).toBe(200);
    expect((await deliver(event)).status).toBe(200);
    await waitFor(async () => (await rowsOf(orgId)).length === 1);
    const [jobs] = await sql<{ n: number }[]>`
      select count(*)::int as n from pgboss.job where name = 'stripe-event'`;
    expect(jobs!.n).toBe(1);
  });

  it("makes two rows for two completed one-time checkouts", async () => {
    const { orgId } = await ownerOfNewOrg("twice-org");
    await deliver(sessionEvent(randomUUID(), orgId));
    await deliver(sessionEvent(randomUUID(), orgId));
    await waitFor(async () => (await rowsOf(orgId)).length === 2);
    expect((await rowsOf(orgId)).map((r) => r.kind)).toEqual(["one_time", "one_time"]);
  });

  it("records a delayed payment when it succeeds later, and a checkout that needed no payment", async () => {
    const { orgId } = await ownerOfNewOrg("delayed-org");
    // A delayed method: completed arrives unpaid (nothing yet), async_payment_succeeded later.
    const delayed = randomUUID();
    const unpaid = await deliver(sessionEvent(delayed, orgId, { payment_status: "unpaid" }));
    expect(await unpaid.json()).toEqual({ received: false });
    expect(await rowsOf(orgId)).toHaveLength(0);
    expect(
      (
        await deliver(
          sessionEvent(
            randomUUID(),
            orgId,
            { id: `cs_${delayed}`, payment_status: "paid" },
            "checkout.session.async_payment_succeeded",
          ),
        )
      ).status,
    ).toBe(200);
    await waitFor(async () => (await rowsOf(orgId)).length === 1);
    // A 100% promotion code: completed with no_payment_required.
    await deliver(sessionEvent(randomUUID(), orgId, { payment_status: "no_payment_required" }));
    await waitFor(async () => (await rowsOf(orgId)).length === 2);
  });

  it("ignores a checkout that is unpaid, a subscription-mode session and one without our metadata", async () => {
    const { orgId } = await ownerOfNewOrg("ignored-org");
    for (const extra of [
      { payment_status: "unpaid" },
      { mode: "subscription" },
      { metadata: {} },
    ]) {
      const res = await deliver(sessionEvent(randomUUID(), orgId, extra));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ received: false });
    }
    // Same org, a real one afterwards: the queue is still working and only it was recorded.
    await deliver(sessionEvent(randomUUID(), orgId));
    await waitFor(async () => (await rowsOf(orgId)).length === 1);
  });
});

describe("subscriptions", () => {
  it("follows created, updated and deleted on one row, and the billing page shows the plan", async () => {
    const { cookie, orgId } = await ownerOfNewOrg("sub-org");
    const sub = `sub_${randomUUID()}`;
    const plan = async () =>
      (
        (await (await fetch(`${app.baseUrl}/billing`, { headers: { cookie } })).json()) as {
          currentPlan: string;
        }
      ).currentPlan;
    const statusIs = (s: string) => async () => (await rowsOf(orgId))[0]?.status === s;

    await deliver(subEvent("customer.subscription.created", randomUUID(), sub, orgId, "active"));
    await waitFor(statusIs("active"));
    expect(await plan()).toBe("pro");
    await deliver(subEvent("customer.subscription.updated", randomUUID(), sub, orgId, "past_due"));
    await waitFor(statusIs("past_due"));
    expect(await plan()).toBe("pro");
    await deliver(subEvent("customer.subscription.deleted", randomUUID(), sub, orgId, "canceled"));
    await waitFor(statusIs("canceled"));
    expect(await plan()).toBe("free");
    expect(await rowsOf(orgId)).toHaveLength(1);
  });

  it("takes the plan from the price, so a portal switch to yearly shows yearly while the metadata still says monthly", async () => {
    const { orgId } = await ownerOfNewOrg("switch-org");
    const sub = `sub_${randomUUID()}`;
    const planIs = (p: string) => async () => (await rowsOf(orgId))[0]?.plan_id === p;
    await deliver(subEvent("customer.subscription.created", randomUUID(), sub, orgId, "active"));
    await waitFor(planIs("pro_monthly"));
    await deliver(
      subEvent("customer.subscription.updated", randomUUID(), sub, orgId, "active", PRICE_YEARLY),
    );
    await waitFor(planIs("pro_yearly"));
    expect(await rowsOf(orgId)).toHaveLength(1);
  });

  it("answers 200 and records nothing for a subscription we did not start and for other event types", async () => {
    const { orgId } = await ownerOfNewOrg("other-org");
    const foreign = subEvent(
      "customer.subscription.updated",
      randomUUID(),
      "sub_x",
      orgId,
      "active",
    );
    foreign.data.object.metadata = {} as never;
    expect(await (await deliver(foreign)).json()).toEqual({ received: false });
    const other = { id: "evt_other", object: "event", type: "invoice.paid", data: { object: {} } };
    expect(await (await deliver(other)).json()).toEqual({ received: false });
    expect(await rowsOf(orgId)).toHaveLength(0);
  });
});

describe("without a secret", () => {
  it("refuses every delivery when STRIPE_WEBHOOK_SECRET is unset", async () => {
    const bare = await createApp({ env: loadEnv({ ...process.env, STRIPE_WEBHOOK_SECRET: "" }) });
    await bare.listen(0, "127.0.0.1");
    try {
      const { port } = bare.getHttpServer().address() as { port: number };
      const payload = JSON.stringify({ id: "evt_1", object: "event", type: "invoice.paid" });
      const header = sign(payload, "");
      const res = await fetch(`http://127.0.0.1:${port}/api/webhooks/stripe`, {
        method: "POST",
        headers: { "content-type": "application/json", "stripe-signature": header },
        body: payload,
      });
      expect(res.status).toBe(400);
    } finally {
      await bare.close();
    }
  });
});
