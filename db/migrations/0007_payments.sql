-- PRD 2.4: payments. One Stripe customer per org (our table, not a column on Better Auth's
-- organization table), and one purchases table for subscriptions and one-time purchases.

create table stripe_customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references organization (id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);

-- A subscription is one row, updated in place (unique subscription id). A one-time purchase
-- is one row per completed checkout (unique session id), so an org that buys twice has two
-- rows. The unique keys make a replayed webhook change nothing (3.1b).
create table purchases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization (id) on delete cascade,
  kind text not null check (kind in ('subscription', 'one_time')),
  plan_id text not null,
  -- Stripe's subscription status; null for a one-time purchase.
  status text,
  subscription_id text unique,
  checkout_session_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (kind = 'subscription' and subscription_id is not null and status is not null
      and checkout_session_id is null)
    or
    (kind = 'one_time' and checkout_session_id is not null and subscription_id is null
      and status is null)
  )
);
create index purchases_organization_id_idx on purchases (organization_id);
