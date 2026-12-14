import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  authSubject: text("auth_subject").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
});

export const rules = pgTable("rules", {
  id: serial("id").primaryKey(),
  /** Null for the built-in rules every user gets. */
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  /** Matched case-insensitively anywhere in the cleaned description. */
  pattern: text("pattern").notNull(),
  categoryId: integer("category_id")
    .notNull()
    .references(() => categories.id, { onDelete: "cascade" }),
  priority: integer("priority").notNull().default(0),
});

export const statements = pgTable(
  "statements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    issuer: text("issuer").notNull(),
    /** A name the user chooses for the card, never its number. */
    cardLabel: text("card_label").notNull(),
    periodStart: date("period_start", { mode: "string" }).notNull(),
    periodEnd: date("period_end", { mode: "string" }).notNull(),
    /** Hash of the issuer, period and rows, so the same statement can't be uploaded twice. */
    fingerprint: text("fingerprint").notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.issuer, t.cardLabel, t.periodEnd),
    unique().on(t.userId, t.fingerprint),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    statementId: uuid("statement_id")
      .notNull()
      .references(() => statements.id, { onDelete: "cascade" }),
    /** The date the card was used. */
    date: date("transaction_date", { mode: "string" }).notNull(),
    description: text("description").notNull(),
    /** Minor units (cents). Spending is positive, credits are negative. */
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
    categorySource: text("category_source", { enum: ["rule", "user"] }),
  },
  (t) => [
    index().on(t.userId, t.date),
    check("category_source_values", sql`${t.categorySource} in ('rule', 'user')`),
  ],
);
