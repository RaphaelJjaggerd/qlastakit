-- PRD 2.3 / 3.1: every product table has an org id. No deploy exists yet, so the existing
-- notes rows (which belong to no org) are deleted rather than backfilled.
delete from notes;

alter table notes
  add column organization_id uuid not null references organization (id) on delete cascade;
create index notes_organization_id_idx on notes (organization_id);
