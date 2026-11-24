// TypeScript view of the tables. The SQL in /db/migrations is the source of truth:
// change the SQL first, then mirror it here (or run `pnpm --filter @qlastakit/db pull`).
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const notes = pgTable("notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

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
});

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

export const verification = pgTable("verification", {
  id: uuid("id").primaryKey().defaultRandom(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", stamp).notNull(),
  createdAt: timestamp("created_at", stamp).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", stamp).notNull().defaultNow(),
});
