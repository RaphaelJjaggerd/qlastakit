-- PRD 2.4: the AI chat demo's per-user daily message cap. One row per user per UTC day; the
-- count goes up in a single upsert that refuses to pass the cap, so concurrent requests
-- cannot overshoot it. Old days are never read again and are not cleaned up in v1.
create table ai_usage (
  user_id uuid not null references "user" (id) on delete cascade,
  day date not null,
  count integer not null,
  primary key (user_id, day)
);
