# supastarter  (vetted 2026-11-24, extended 2026-12-01, mode study)

## Summary
A Next.js 15 + Hono + Prisma SaaS kit from early 2025 (better-auth 1.1.14). Study mode:
nothing is copied or ported, so there are no keep/fix/reject verdicts. The auth, mail,
organization and settings paths show the shape of the features and several edge cases
worth handling. No verdict needs an owner decision.

## Files
Study mode: no per-file verdicts. Paths read (all exist): `packages/auth/auth.ts`,
`packages/auth/client.ts`, `packages/auth/lib/organization.ts`,
`packages/auth/plugins/invitation-only/`, `packages/api/src/routes/organizations/`,
`packages/mail/src/{provider,util}/`, `packages/mail/emails/`,
`apps/web/modules/saas/{settings,organizations,onboarding}/`, `config/index.ts`.
Not run: no tests were executed (reference is read-only, untrusted).

## Ideas worth taking
- Auth plugins: organization, admin, magic link, passkey, username, openAPI, and a custom
  invitation-only plugin. Social login Google and GitHub with account linking trusted
  only for those two. Session 30 days with a short cookie cache. (qlastakit: 2.4a, 3.7.)
- Email verification and password reset are callbacks that call `sendEmail`;
  `requireEmailVerification` follows whether signup is enabled. (2.4b, 2.4c.)
- Invite email links to sign-in or sign-up depending on whether the user exists, with
  the invitation id and email in the query. (2.8a.)
- Membership check helper that answers 404 for non-members (hides org existence). (2.7.)
- Slug: slugify, try up to 3 times, then append a short random suffix. (2.6a.)
- Roles owner, admin, member. Org switcher plus an active-org provider. (2.6b, 2.8b.)
- Mail: one `sendEmail`, a template registry rendering HTML and text, subjects from
  translations, provider chosen in one place with a console provider. (2.3.)
- Settings inventory: account general (name, avatar, language, email), security
  (password, sessions, connected accounts), danger zone; org general (name, logo,
  delete), members plus invitations, billing. No notifications screen. (3.3.)
- `requireOrganization` in config pushes a user with no org into org creation; qlastakit
  instead creates a personal org on signup (2.6a).

## Defects seen (do not repeat)
- Auth and invite emails are sent inline and `sendEmail` swallows errors and returns
  `false`: failures are silent. qlastakit sends through pg-boss with retries (2.2, 2.3).
- `forbiddenOrganizationSlugs` is configured but never enforced.
- Slug check-then-create is racy; use a unique index and retry on conflict.
- Invitation-only plugin checks `status: "pending"` but not expiry.
- Seat sync only on accept-invitation and remove-member, not on role change or leave.
- Mail ignores the user's stored `locale` and reads only a cookie.
- Business logic sits inside Hono route handlers; Prisma schema; 2025 library calls.
  All already covered by PRD §3.5.
- No rate-limit config found; qlastakit's limits are 2.4c and 2.5 (Postgres, no Redis).
- Not verified: invite expiry default (better-auth default, not set in the repo).

## Payments, storage and AI (added 2026-12-01, card 3.0)
Read by a scout (Glob, Grep, Read only). The Creem and Chargebee providers and the web
`payments` components were not opened. I did not re-read the cited lines myself. Paths
are under `references/supastarter/`.

### Ideas worth taking
- Provider contract (`packages/payments/types.ts:1-40`): `createCheckoutLink`,
  `createCustomerPortalLink`, `setSubscriptionSeats`, `getInvoices`, `webhookHandler`.
  Small enough to keep; qlastakit's adapter takes plain args and returns plain data
  (the webhook verifies the signature, core applies the event). (3.1a, 3.1b.)
- Stripe webhook events that matter (`provider/stripe/index.ts:129-272`): signature
  verified with `constructEventAsync`; `checkout.session.completed` (one-time purchase),
  `customer.subscription.created` / `updated` / `deleted`. Others return 200. (3.1b.)
- Purchase model (`schema.prisma:165-180`): one table for subscriptions and one-time
  purchases, owned by a user or an org, `subscriptionId` unique. (3.1a.)
- Seat sync on invite accept and member change (`auth/lib/organization.ts:21-59`). (3.2.)
- Storage: signed PUT URL via S3 presign, short expiry (60s). (3.4.)
- AI: streaming endpoint plus a persisted chat per user or org (`AiChat`). (3.5.)

### Defects seen (do not repeat)
- Stripe client has no pinned `apiVersion` (`stripe/index.ts:26`, stripe ^17.5).
- Webhook not idempotent: one-time create (:178) and subscription create (:206) are plain
  inserts; a retry duplicates or hits the unique key, returns 400, Stripe retries again.
  `deleted` (:248) throws when the row is missing; `updated` (:234) silently drops.
  No Stripe session or event id stored. Use a unique event or session key and upsert.
- `:266` echoes raw error text to the caller.
- Purchase `organizationId` and `userId` both nullable with no check constraint. Add a
  CHECK that exactly one is set.
- `routes/payments/router.ts:182-204`: portal link skips ownership checks when a purchase
  has neither owner; `purchaseId` optional. `:47-57` and `lib/purchases.ts:6-15` list
  purchases by org with no membership check. `:109-126` checkout for any org with no
  membership check; `productId` not validated against configured plans; `redirectUrl`
  goes straight to `success_url` (open redirect). Every one needs the membership check
  (2.7 pattern) and an allowlist.
- Seat sync is swallowed on error and not hooked on member removal or leave; no webhook
  reconciliation.
- `provider/lemonsqueezy/index.ts:98-103` `getInvoices` calls itself (infinite recursion);
  `:36` `parseInt(productId)`. Do not use as proof the contract holds.
- `routes/uploads.ts:43-45`: any signed-in user can get a PUT URL for any key (can
  overwrite others' files). `storage/provider/s3/index.ts:48-70`: ContentType fixed to
  `image/jpeg`, no size limit, no key prefix. Scope keys to user or org, check type
  and size.
- `routes/ai.ts:151-184`: `onFinish` overwrites stored `messages` with client-supplied
  history, so the server trusts the client and concurrent writes race; no length limit
  (:133-137); org chats open to any member with no role check. `ai ^4.1.0` and
  `ai/react` `useChat` are outdated (follow current AI SDK docs, PRD §3.5). `AiChat` is
  `messages Json[]` with no indexes; use a messages table and indexes.
- Logic inside route handlers, Prisma, 2025 library calls: already PRD §3.5.

### Verdicts needing an owner decision
None. Study mode: nothing copied.

## Adaptation
Follow the translation table in `docs/REFERENCES.md`. For every library call, cite the
current docs in the task log (PRD §3.5).

## Tests
None run. Nothing to bring along; qlastakit writes its own API tests.
