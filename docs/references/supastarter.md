# supastarter  (vetted 2026-11-24, mode study)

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

## Adaptation
Follow the translation table in `docs/REFERENCES.md`. For every library call, cite the
current docs in the task log (PRD §3.5).

## Tests
None run. Nothing to bring along; qlastakit writes its own API tests.
