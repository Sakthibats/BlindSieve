import { eq, isNull } from "drizzle-orm";
import type { Db } from "./client";
import { categories, rules, users } from "./schema";

export const CATEGORY_NAMES = [
  "Groceries",
  "Dining",
  "Transport",
  "Shopping",
  "Subscriptions",
  "Bills",
  "Travel",
  "Health",
  "Payments and credits",
  "Other",
] as const;

type CategoryName = (typeof CATEGORY_NAMES)[number];

// Built-in rules: common merchants, matched anywhere in the cleaned description. More specific
// patterns win over shorter ones (GRAB *FOOD before GRAB).
const BUILT_IN_RULES: [string, CategoryName][] = [
  ["FAIRPRICE", "Groceries"],
  ["NTUC", "Groceries"],
  ["COLD STORAGE", "Groceries"],
  ["GIANT", "Groceries"],
  ["SHENG SIONG", "Groceries"],
  ["DON DON DONKI", "Groceries"],
  ["GRAB *FOOD", "Dining"],
  ["GRABFOOD", "Dining"],
  ["FOODPANDA", "Dining"],
  ["DELIVEROO", "Dining"],
  ["MCDONALD", "Dining"],
  ["STARBUCKS", "Dining"],
  ["TOAST BOX", "Dining"],
  ["YA KUN", "Dining"],
  ["KOPITIAM", "Dining"],
  ["GRAB", "Transport"],
  ["GOJEK", "Transport"],
  ["SIMPLYGO", "Transport"],
  ["TRANSIT LINK", "Transport"],
  ["COMFORTDELGRO", "Transport"],
  ["SHOPEE", "Shopping"],
  ["LAZADA", "Shopping"],
  ["AMAZON", "Shopping"],
  ["TAOBAO", "Shopping"],
  ["UNIQLO", "Shopping"],
  ["IKEA", "Shopping"],
  ["NETFLIX", "Subscriptions"],
  ["SPOTIFY", "Subscriptions"],
  ["DISNEY", "Subscriptions"],
  ["APPLE.COM", "Subscriptions"],
  ["SP SERVICES", "Bills"],
  ["SINGTEL", "Bills"],
  ["STARHUB", "Bills"],
  ["AIRBNB", "Travel"],
  ["AGODA", "Travel"],
  ["BOOKING.COM", "Travel"],
  ["SINGAPORE AIRLINES", "Travel"],
  ["SCOOT", "Travel"],
  ["GUARDIAN", "Health"],
  ["WATSONS", "Health"],
];

/** Adds the categories and built-in rules if missing. Safe to run any number of times. */
export async function seed(db: Db): Promise<void> {
  await db
    .insert(categories)
    .values(CATEGORY_NAMES.map((name) => ({ name })))
    .onConflictDoNothing();
  const ids = new Map((await db.select().from(categories)).map((c) => [c.name, c.id]));

  const existing = await db.select().from(rules).where(isNull(rules.userId));
  const have = new Set(existing.map((r) => r.pattern));
  const missing = BUILT_IN_RULES.filter(([pattern]) => !have.has(pattern));
  if (missing.length > 0) {
    await db.insert(rules).values(
      missing.map(([pattern, name]) => ({ pattern, categoryId: ids.get(name)!, userId: null })),
    );
  }
}

/** Returns the user's id, creating the user on first use. */
export async function ensureUser(db: Db, authSubject: string): Promise<string> {
  await db.insert(users).values({ authSubject }).onConflictDoNothing();
  const [user] = await db.select().from(users).where(eq(users.authSubject, authSubject));
  return user.id;
}

/** Category ids for rows no rule matched. */
export async function fallbackCategories(db: Db): Promise<{ credits: number; other: number }> {
  const rows = await db.select().from(categories);
  const id = (name: CategoryName) => rows.find((c) => c.name === name)!.id;
  return { credits: id("Payments and credits"), other: id("Other") };
}
