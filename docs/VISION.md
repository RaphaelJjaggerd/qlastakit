# Vision: from qlastakit to Qlastabase

Context for decisions in the kit. Nothing here is scheduled. Each stage gets its own
PRD when the stage before it is in real use.

## The idea

Every way of creating a project writes the same small manifest, and one engine turns
that manifest into a project.

```json
// qlastakit.json
{
  "name": "my-app",
  "apps": ["web", "mobile"],
  "api": "nestjs",
  "modules": ["auth", "payments:stripe", "email"]
}
```

## Two shapes of project

Both shapes use the same `packages/ts/core`. The manifest says which one a project is.

- **Full** (`"api": "nestjs"`): apps call the NestJS API through the generated client.
  For SaaS with orgs, billing, mobile apps or non-TS services.
- **Light** (`"api": "none"`): the web app calls core directly from TanStack Start
  server functions. No API service. For small apps that need a database but no backend
  of their own.

Only Full is built in v1. To keep Light possible: no business logic in NestJS
controllers, and core never assumes it runs inside NestJS.

Use case: Made In, a Wordle-like game where you pin on a map where a company's products
are made. It needed only server functions, a database and maybe realtime, but still
took setting up a VPS, a database and hosting by hand. Qlastabase solves that: pick the
Light shape, get managed Postgres and realtime already wired.

## Stages

1. **qlastakit v1** (see `docs/PRD.md`). The kit, proven by its live reference deploy,
   then hardened by real projects built from it.
2. **Engine + CLI.** Lives in this repo. Templates are extracted from the kit:
   a base plus additive modules, each with a small `module.json` (dependencies, env
   vars, migrations, tasks, an AGENTS.md section). `npx create-qlastakit` asks
   questions, writes the manifest, calls the engine. Generated projects keep their
   `qlastakit.json` so `add <module>` works later.
3. **Web GUI.** A form that builds the manifest, like better-t-stack's builder.
4. **Qlastabase builder.** A separate repo. Chat UI where the AI calls the engine as
   tools and writes only business logic, following the generated `AGENTS.md`. Projects
   run in a sandbox for live preview. More structured than bolt.new or Lovable because
   output starts from tested modules.
5. **Qlastabase platform.** Hosting, managed Postgres, logs, monitoring, domains.
   Starts as a wrapper over existing infrastructure (Coolify, Fly or Railway).
   Running our own infrastructure comes last.

## What this means for the kit today

- Modules stay additive and self-contained, so they can become templates later.
- Every app and service ships a Dockerfile, the unit Qlastabase will host.
- `AGENTS.md` and the recipes are part of the product, not documentation on the side.
- Nothing in the kit may assume it is the only project in the world: no hardcoded
  names, domains or secrets.

## Built-in services, swappable providers

Qlastabase gets projects from idea to production fast, on clean code, not AI slop.
Part of that is not making builders sign up for five services on day one.

How it works:

- The kit uses third-party services today (Resend, Stripe, R2...), each behind a
  small interface with swappable adapters.
- Later, Qlastabase adds its own simplified services as one more adapter each, and
  new projects default to them.
- When a project outgrows a built-in service, the builder switches to the bigger
  provider by changing config. No code changes.

Rules:

- Built-in services speak standard protocols (S3 API, plain Postgres, the same send
  interface for email), so leaving Qlastabase is a config change plus a data export.
  Being easy to leave is part of why people will trust it enough to start.
- Build in-house only what is a commodity:

| Service | Built-in? | Why |
|---|---|---|
| Postgres, storage, jobs, cache | Yes | Host open-source pieces (Postgres, MinIO or Garage, pg-boss, Valkey) |
| Email | Wrap, don't build | Deliverability is the hard part; build a thin layer on Amazon SES |
| Payments | Never | Licensing, fraud and compliance stay with Stripe, Paystack or Polar |

### Auth providers

Auth is swappable too: Better Auth (default), Clerk, Kinde or WorkOS.

- Core depends on a small identity interface (current user, current org, role),
  never on an auth library's types.
- Better Auth runs in-app and stores users in our own Postgres. Hosted providers
  keep users on their servers, so their adapter mirrors users and orgs into our
  database through their webhooks, and the rest of the app reads only our tables.
- Organization and role models differ between providers. Each adapter maps the
  provider's model onto ours (owner, admin, member, one owner per org). Where a
  provider can't express a rule, the adapter says so; it never weakens the rule.
- Only Better Auth ships in v1. Other providers are added after v1, one adapter at a
  time, when a project needs them.
