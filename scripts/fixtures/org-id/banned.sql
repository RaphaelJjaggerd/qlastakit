-- A product table with no organization_id: the check must report `orphans`.
create table orphans (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  created_at timestamptz not null default now()
);

-- Not flagged: an exempt table and a table that gets its org id by alter.
create table rate_limit (id uuid primary key);
create table later (id uuid primary key);
alter table later add column organization_id uuid not null;
