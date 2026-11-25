-- Better Auth's organization plugin tables (PRD 2.2: hand-written, UUID ids, mirrored in
-- Drizzle) plus the active-org column on session and the `personal` flag (PRD 2.3).
create table organization (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  logo text,
  metadata text,
  -- True for the org every user gets at sign-up. Declared to Better Auth as an additional field.
  personal boolean not null default false,
  created_at timestamptz not null default now()
);

create table member (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization (id) on delete cascade,
  user_id uuid not null references "user" (id) on delete cascade,
  role text not null default 'member',
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index member_user_id_idx on member (user_id);

create table invitation (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organization (id) on delete cascade,
  email text not null,
  role text,
  status text not null default 'pending',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  inviter_id uuid not null references "user" (id) on delete cascade
);
create index invitation_organization_id_idx on invitation (organization_id);
create index invitation_email_idx on invitation (email);

alter table session
  add column active_organization_id uuid references organization (id) on delete set null;
