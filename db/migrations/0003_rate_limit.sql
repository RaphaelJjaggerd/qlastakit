-- Better Auth's rate limiter storage (PRD 2.2: hand-written, mirrored in Drizzle). The limiter
-- keeps one row per key (client IP + route): a request count and the time of the last one.
create table rate_limit (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  count integer not null,
  last_request bigint not null
);
