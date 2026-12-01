-- Product tables that carry an organization_id, in the create and by a later alter.
create table if not exists things (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table "later_things" (
  id uuid primary key default gen_random_uuid()
);
alter table later_things
  add column organization_id uuid not null references organization (id) on delete cascade;
