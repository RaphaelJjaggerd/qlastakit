-- One row per auth email that was queued (PRD 2.3 auth email caps, counters in Postgres).
-- The per-address caps count rows by (address, kind) and the per-IP cap counts rows by ip,
-- all over the last hour. `ip` is null when no trustworthy client IP could be read.
create table auth_email_send (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('verification', 'reset')),
  address text not null,
  ip text,
  created_at timestamptz not null default now()
);

create index auth_email_send_address_idx on auth_email_send (address, kind, created_at);
create index auth_email_send_ip_idx on auth_email_send (ip, created_at);
