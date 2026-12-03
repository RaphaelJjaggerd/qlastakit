// Env vars are validated with zod once, at boot. A bad env refuses to boot with one
// message naming every problem. A provider's keys (Resend, Stripe, ...) become required
// only when that provider's adapter is selected: each module card adds its own rule here
// and its names to .env.example, so tests, CI and the spec export boot from .env.example.
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().min(0).max(65535).default(8787),
  DATABASE_URL: z.string().min(1),
  // Comma-separated origins allowed to call the API cross-origin. Empty in v1: the
  // browser sees one origin through the proxy (PRD 2.6).
  CORS_ORIGINS: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  // Better Auth (PRD 2.3). The URL is the public origin the browser uses (it is also the
  // trusted origin for cookie requests); the secret signs cookies. The .env.example value
  // is for local dev and tests only. Only development may leave the URL out (checked below).
  BETTER_AUTH_URL: z.url().optional(),
  BETTER_AUTH_SECRET: z.string().min(32),
  // Better Auth's rate limiter on every auth route, stored in Postgres (PRD 2.3). On unless
  // switched off: .env.example turns it off for local dev, the test run and the smoke run
  // (every request there comes from one IP); the tests that prove the limits turn it on.
  AUTH_RATE_LIMIT: z.stringbool().default(true),
  // The request header that carries the real client IP behind the proxies (PRD 2.3). Without
  // it every request arrives from the proxy's address. The default works only behind a proxy
  // that sets or appends x-forwarded-for; task 4.3 sets Better Auth's trustedProxies.
  TRUSTED_IP_HEADER: z.string().min(1).default("x-forwarded-for"),
  // Auth email caps per hour (PRD 2.3): per address, counted per type (verification, reset),
  // and per client IP across all auth emails. .env.example raises them for local dev, the
  // test run and the smoke run (one address or IP sends many); the cap tests set their own.
  AUTH_EMAIL_ADDRESS_MAX: z.coerce.number().int().min(1).default(3),
  AUTH_EMAIL_IP_MAX: z.coerce.number().int().min(1).default(10),
  // Most orgs one user can belong to, personal org and joined orgs included (PRD 2.3).
  ORGANIZATION_LIMIT: z.coerce.number().int().min(1).default(5),
  // Invite caps (PRD 2.3): per recipient address per hour, and per org per day.
  INVITE_ADDRESS_HOUR_MAX: z.coerce.number().int().min(1).default(3),
  INVITE_ORG_DAY_MAX: z.coerce.number().int().min(1).default(20),
  // Email (PRD 2.4): `console` prints a line and saves the HTML; `resend` sends for real.
  EMAIL_ADAPTER: z.enum(["console", "resend"]).default("console"),
  // Where the console adapter saves emails (gitignored). Relative to the API's cwd.
  EMAIL_CONSOLE_DIR: z.string().min(1).default(".emails"),
  // Required only when EMAIL_ADAPTER=resend (checked below).
  EMAIL_FROM: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  // Payments (PRD 2.4): `fake` makes no network call; `stripe` is the real provider. The
  // Stripe keys and price IDs are required only when PAYMENTS_ADAPTER=stripe (checked below).
  PAYMENTS_ADAPTER: z.enum(["fake", "stripe"]).default("fake"),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_PRICE_PRO_MONTHLY: z.string().optional(),
  STRIPE_PRICE_PRO_YEARLY: z.string().optional(),
  STRIPE_PRICE_ONE_TIME: z.string().optional(),
  // The webhook signing secret (whsec_...); required when PAYMENTS_ADAPTER=stripe. Unset, the
  // webhook endpoint refuses every request.
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  // File storage (PRD 2.4): `fake` keeps objects in memory; `s3` talks to any S3 API (R2 in
  // production, a local container in dev). The S3 keys are required only when STORAGE_ADAPTER=s3.
  STORAGE_ADAPTER: z.enum(["fake", "s3"]).default("fake"),
  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().min(1).default("auto"),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  // Where browsers read public objects (the bucket's public origin), no trailing slash needed.
  S3_PUBLIC_URL: z.url().optional(),
  // AI (PRD 2.4): `fake` is the AI SDK's mock model; `openai-compatible` talks to any
  // OpenAI-compatible endpoint (OpenRouter included). The base URL and key are required only
  // then (checked below). The default model is a cheap one.
  AI_ADAPTER: z.enum(["fake", "openai-compatible"]).default("fake"),
  AI_BASE_URL: z.url().optional(),
  AI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().min(1).default("openai/gpt-4o-mini"),
  // Messages one user may send a day (resets at 00:00 UTC).
  AI_DAILY_CAP: z.coerce.number().int().min(1).default(20),
  // Google sign-in (PRD 2.3) is on only when both are set (checked below). Empty counts as unset.
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
});

// Cross-field rules: a provider's keys only when it is selected, and no stand-in adapter
// in production (verification and reset emails would vanish without an error).
const checked = schema
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "development" && !env.BETTER_AUTH_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["BETTER_AUTH_URL"],
        message: "required outside development (the public origin of the app)",
      });
    }
    if (env.EMAIL_ADAPTER === "resend") {
      for (const key of ["EMAIL_FROM", "RESEND_API_KEY"] as const) {
        if (!env[key])
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `required when EMAIL_ADAPTER=resend`,
          });
      }
    }
    if (env.PAYMENTS_ADAPTER === "stripe") {
      for (const key of [
        "STRIPE_SECRET_KEY",
        "STRIPE_PRICE_PRO_MONTHLY",
        "STRIPE_PRICE_PRO_YEARLY",
        "STRIPE_PRICE_ONE_TIME",
        "STRIPE_WEBHOOK_SECRET",
      ] as const) {
        if (!env[key])
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `required when PAYMENTS_ADAPTER=stripe`,
          });
      }
    }
    if (env.STORAGE_ADAPTER === "s3") {
      for (const key of [
        "S3_ENDPOINT",
        "S3_BUCKET",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
        "S3_PUBLIC_URL",
      ] as const) {
        if (!env[key])
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `required when STORAGE_ADAPTER=s3`,
          });
      }
    }
    if (env.AI_ADAPTER === "openai-compatible") {
      for (const key of ["AI_BASE_URL", "AI_API_KEY"] as const) {
        if (!env[key])
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `required when AI_ADAPTER=openai-compatible`,
          });
      }
    }
    // One without the other is a typo, not a choice: refuse rather than quietly leave it off.
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      for (const key of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] as const) {
        if (!env[key])
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: "required when the other Google variable is set (or unset both)",
          });
      }
    }
    if (env.NODE_ENV === "production" && env.AI_ADAPTER === "fake") {
      ctx.addIssue({
        code: "custom",
        path: ["AI_ADAPTER"],
        message: "must not be fake when NODE_ENV=production (the chat would only echo a stub)",
      });
    }
    if (env.NODE_ENV === "production" && env.STORAGE_ADAPTER === "fake") {
      ctx.addIssue({
        code: "custom",
        path: ["STORAGE_ADAPTER"],
        message: "must not be fake when NODE_ENV=production (uploads would be lost)",
      });
    }
    if (env.NODE_ENV === "production" && env.PAYMENTS_ADAPTER === "fake") {
      ctx.addIssue({
        code: "custom",
        path: ["PAYMENTS_ADAPTER"],
        message: "must not be fake when NODE_ENV=production (no payment would be taken)",
      });
    }
    if (env.NODE_ENV === "production" && env.EMAIL_ADAPTER === "console") {
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_ADAPTER"],
        message: "must not be console when NODE_ENV=production (emails would never be sent)",
      });
    }
  })
  .transform((env) => ({
    ...env,
    BETTER_AUTH_URL: env.BETTER_AUTH_URL ?? "http://localhost:3000",
  }));

export type Env = z.output<typeof checked>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = checked.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment, refusing to boot:\n${problems.join("\n")}`);
  }
  return parsed.data;
}
