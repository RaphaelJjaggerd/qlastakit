// TypeScript view of the tables. The SQL in /db/migrations is the source of truth:
// change the SQL first, then mirror it here (or run `pnpm --filter @qlastakit/db pull`).
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Every product table has an org id (PRD 3.1), added in 0006. `organization` is declared
    // further down, hence the lazy reference.
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notes_organization_id_idx").on(t.organizationId)],
);

// Better Auth's tables (0002). Property names are Better Auth's field names, which its
// Drizzle adapter looks up; the exports are named after its models.
const stamp = { withTimezone: true } as const;

export const user = pgTable("user", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", stamp).notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: uuid("id").primaryKey().defaultRandom(),
  expiresAt: timestamp("expires_at", stamp).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", stamp).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  // The organization plugin's active org (0005).
  activeOrganizationId: uuid("active_organization_id").references(() => organization.id, {
    onDelete: "set null",
  }),
});

// The organization plugin's tables (0005).
export const organization = pgTable("organization", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  metadata: text("metadata"),
  personal: boolean("personal").notNull().default(false),
  createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
});

export const member = pgTable(
  "member",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"),
    createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
  },
  (t) => [unique().on(t.organizationId, t.userId), index("member_user_id_idx").on(t.userId)],
);

export const invitation = pgTable(
  "invitation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", stamp).notNull(),
    createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
    inviterId: uuid("inviter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [
    index("invitation_organization_id_idx").on(t.organizationId),
    index("invitation_email_idx").on(t.email),
  ],
);

export const account = pgTable("account", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: uuid("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", stamp),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", stamp),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", stamp).notNull().defaultNow(),
});

// Better Auth's rate limiter (0003). `lastRequest` is epoch milliseconds, so it is a bigint
// read back as a number.
export const rateLimit = pgTable("rate_limit", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// Auth emails that were queued, for the per-address and per-IP caps (0004).
export const authEmailSend = pgTable(
  "auth_email_send",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind", { enum: ["verification", "reset"] }).notNull(),
    address: text("address").notNull(),
    ip: text("ip"),
    createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
  },
  (t) => [
    index("auth_email_send_address_idx").on(t.address, t.kind, t.createdAt),
    index("auth_email_send_ip_idx").on(t.ip, t.createdAt),
  ],
);

// Payments (0007). One Stripe customer per org.
export const stripeCustomers = pgTable("stripe_customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .unique()
    .references(() => organization.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").notNull().unique(),
  createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
});

// Subscriptions and one-time purchases (0007). The SQL has the CHECK tying kind to the keys.
export const purchases = pgTable(
  "purchases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["subscription", "one_time"] }).notNull(),
    planId: text("plan_id").notNull(),
    status: text("status"),
    subscriptionId: text("subscription_id").unique(),
    checkoutSessionId: text("checkout_session_id").unique(),
    createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", stamp).notNull().defaultNow(),
  },
  (t) => [index("purchases_organization_id_idx").on(t.organizationId)],
);

// The AI chat demo's per-user daily message count (0008). `day` is the UTC date.
export const aiUsage = pgTable(
  "ai_usage",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

export const verification = pgTable("verification", {
  id: uuid("id").primaryKey().defaultRandom(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", stamp).notNull(),
  createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", stamp).notNull().defaultNow(),
});
