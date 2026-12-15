import {
  hasNoLongNumbers,
  UploadSchema,
  type Category,
  type MonthlyTotal,
  type RuleResult,
  type StatementSummary,
  type Transaction,
  type Upload,
  type UploadResult,
} from "@blindsieve/shared";
import { createHash } from "node:crypto";
import { and, asc, count, desc, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { categorise, orderRules } from "./categorise";
import type { Db } from "./db/client";
import { categories, rules, statements, transactions, users } from "./db/schema";
import { ensureUser, fallbackCategories } from "./db/seed";

// Single user for now: every request acts as this local owner. Before a second user, this
// becomes the signed-in identity (see docs/design.md).
export const LOCAL_OWNER = "local-owner";

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const CategoryPatch = z.strictObject({ categoryId: z.number().int().positive() });
const RuleInput = z.strictObject({
  /** Matched case-insensitively anywhere in a description, so at least 3 characters. */
  pattern: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .refine(hasNoLongNumbers, { message: "Pattern contains a long number" }),
  categoryId: z.number().int().positive(),
});

function firstDayOf(month: string): string {
  return `${month}-01`;
}

function firstDayAfter(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, "0")}-01`;
}

/**
 * The same statement always hashes the same, whatever card name it is given, so it can't be
 * uploaded twice. To upload it again, the user deletes it first.
 */
function fingerprint(upload: Upload) {
  const rows = upload.rows.map((r) => [r.date, r.description, r.amountMinor, r.currency].join("|")).sort();
  return createHash("sha256")
    .update([upload.issuer, upload.periodStart, upload.periodEnd, ...rows].join("\n"))
    .digest("hex");
}

/** Validation errors name the field and the problem, never the submitted value. */
function invalid(c: Context, error: z.ZodError) {
  return c.json(
    { error: "invalid", issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
    400,
  );
}

/** Categorises with the built-in rules and the user's own, the user's first. */
async function categoriser(db: Db, userId: string) {
  const ordered = orderRules(
    await db
      .select()
      .from(rules)
      .where(or(isNull(rules.userId), eq(rules.userId, userId))),
  );
  const fallbacks = await fallbackCategories(db);
  return (description: string, amountMinor: number) =>
    categorise(description, amountMinor, ordered, fallbacks);
}

const transactionColumns = {
  id: transactions.id,
  date: transactions.date,
  description: transactions.description,
  amountMinor: transactions.amountMinor,
  currency: transactions.currency,
  categoryId: transactions.categoryId,
  categorySource: transactions.categorySource,
};

export function createApp(db: Db) {
  const app = new Hono().basePath("/api");
  let ownerId: Promise<string> | undefined;
  const owner = () => (ownerId ??= ensureUser(db, LOCAL_OWNER));

  app.get("/categories", async (c) => {
    const rows: Category[] = await db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .orderBy(asc(categories.id));
    return c.json(rows);
  });

  app.post("/statements", async (c) => {
    const parsed = UploadSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return invalid(c, parsed.error);
    const upload = parsed.data;
    const userId = await owner();

    const result = await db.transaction(async (tx) => {
      // Either unique constraint (same card and period, or same fingerprint) means it's saved.
      const [statement] = await tx
        .insert(statements)
        .values({
          userId,
          issuer: upload.issuer,
          cardLabel: upload.cardLabel,
          periodStart: upload.periodStart,
          periodEnd: upload.periodEnd,
          fingerprint: fingerprint(upload),
        })
        .onConflictDoNothing()
        .returning({ id: statements.id });
      if (!statement) return null;

      const categoryOf = await categoriser(tx as unknown as Db, userId);
      await tx.insert(transactions).values(
        upload.rows.map((row) => ({
          userId,
          statementId: statement.id,
          date: row.date,
          description: row.description,
          amountMinor: row.amountMinor,
          currency: row.currency,
          categoryId: categoryOf(row.description, row.amountMinor),
          categorySource: "rule" as const,
        })),
      );

      const body: UploadResult = { statementId: statement.id, inserted: upload.rows.length };
      return body;
    });
    if (!result) return c.json({ error: "already uploaded" }, 409);
    return c.json(result, 201);
  });

  app.get("/statements", async (c) => {
    const userId = await owner();
    const rows = await db
      .select({
        id: statements.id,
        issuer: statements.issuer,
        cardLabel: statements.cardLabel,
        periodStart: statements.periodStart,
        periodEnd: statements.periodEnd,
        uploadedAt: statements.uploadedAt,
        transactionCount: count(transactions.id),
        totalMinor: sql<string>`coalesce(sum(${transactions.amountMinor}), 0)`,
        userCategorised: sql<number>`(count(*) filter (where ${transactions.categorySource} = 'user'))::int`,
      })
      .from(statements)
      .leftJoin(transactions, eq(transactions.statementId, statements.id))
      .where(eq(statements.userId, userId))
      .groupBy(statements.id)
      .orderBy(desc(statements.periodEnd), asc(statements.cardLabel));
    return c.json(
      rows.map((r): StatementSummary => ({
        ...r,
        uploadedAt: r.uploadedAt.toISOString(),
        totalMinor: Number(r.totalMinor),
      })),
    );
  });

  app.get("/statements/:id/transactions", async (c) => {
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return invalid(c, id.error);
    const rows: Transaction[] = await db
      .select(transactionColumns)
      .from(transactions)
      .where(and(eq(transactions.statementId, id.data), eq(transactions.userId, await owner())))
      .orderBy(asc(transactions.date), asc(transactions.description));
    return c.json(rows);
  });

  // Its transactions go with it (on delete cascade), including any category the user chose.
  app.delete("/statements/:id", async (c) => {
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return invalid(c, id.error);
    const deleted = await db
      .delete(statements)
      .where(and(eq(statements.id, id.data), eq(statements.userId, await owner())))
      .returning({ id: statements.id });
    if (deleted.length === 0) return c.json({ error: "not found" }, 404);
    return c.body(null, 204);
  });

  app.get("/transactions", async (c) => {
    const month = Month.safeParse(c.req.query("month"));
    if (!month.success) return invalid(c, month.error);
    const userId = await owner();
    const rows: Transaction[] = await db
      .select(transactionColumns)
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          gte(transactions.date, firstDayOf(month.data)),
          lt(transactions.date, firstDayAfter(month.data)),
        ),
      )
      .orderBy(asc(transactions.date), asc(transactions.description));
    return c.json(rows);
  });

  app.patch("/transactions/:id", async (c) => {
    const id = z.uuid().safeParse(c.req.param("id"));
    if (!id.success) return invalid(c, id.error);
    const patch = CategoryPatch.safeParse(await c.req.json().catch(() => null));
    if (!patch.success) return invalid(c, patch.error);
    const userId = await owner();

    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, patch.data.categoryId));
    if (!category) return c.json({ error: "unknown category" }, 400);

    const updated = await db
      .update(transactions)
      .set({ categoryId: category.id, categorySource: "user" })
      .where(and(eq(transactions.id, id.data), eq(transactions.userId, userId)))
      .returning({ id: transactions.id });
    if (updated.length === 0) return c.json({ error: "not found" }, 404);
    return c.body(null, 204);
  });

  // Saves one of the user's rules, then sorts again the rows that rules categorised. Categories
  // the user chose by hand stay as they are.
  app.post("/rules", async (c) => {
    const parsed = RuleInput.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return invalid(c, parsed.error);
    const pattern = parsed.data.pattern.toUpperCase();
    const userId = await owner();

    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, parsed.data.categoryId));
    if (!category) return c.json({ error: "unknown category" }, 400);

    const recategorised = await db.transaction(async (tx) => {
      // One rule per pattern: saving a pattern again changes its category.
      await tx.delete(rules).where(and(eq(rules.userId, userId), eq(rules.pattern, pattern)));
      await tx.insert(rules).values({ userId, pattern, categoryId: category.id });

      const categoryOf = await categoriser(tx as unknown as Db, userId);
      const rows = await tx
        .select({
          id: transactions.id,
          description: transactions.description,
          amountMinor: transactions.amountMinor,
          categoryId: transactions.categoryId,
        })
        .from(transactions)
        .where(and(eq(transactions.userId, userId), eq(transactions.categorySource, "rule")));
      let changed = 0;
      for (const row of rows) {
        const categoryId = categoryOf(row.description, row.amountMinor);
        if (categoryId === row.categoryId) continue;
        await tx.update(transactions).set({ categoryId }).where(eq(transactions.id, row.id));
        changed += 1;
      }
      return changed;
    });
    const body: RuleResult = { recategorised };
    return c.json(body, 201);
  });

  async function monthlyTotals(userId: string, from: string, to: string, categoryId?: number) {
    const month = sql<string>`to_char(${transactions.date}, 'YYYY-MM')`;
    const rows = await db
      .select({
        month,
        categoryId: transactions.categoryId,
        amountMinor: sql<string>`sum(${transactions.amountMinor})`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          gte(transactions.date, firstDayOf(from)),
          lt(transactions.date, firstDayAfter(to)),
          categoryId === undefined ? undefined : eq(transactions.categoryId, categoryId),
        ),
      )
      .groupBy(month, transactions.categoryId)
      .orderBy(month, transactions.categoryId);
    return rows.map((r): MonthlyTotal => ({ ...r, amountMinor: Number(r.amountMinor) }));
  }

  app.get("/analytics/monthly", async (c) => {
    const from = Month.safeParse(c.req.query("from"));
    const to = Month.safeParse(c.req.query("to"));
    if (!from.success) return invalid(c, from.error);
    if (!to.success) return invalid(c, to.error);
    return c.json(await monthlyTotals(await owner(), from.data, to.data));
  });

  app.get("/analytics/trends", async (c) => {
    const category = z.coerce.number().int().positive().safeParse(c.req.query("category"));
    const from = Month.safeParse(c.req.query("from"));
    const to = Month.safeParse(c.req.query("to"));
    if (!category.success) return invalid(c, category.error);
    if (!from.success) return invalid(c, from.error);
    if (!to.success) return invalid(c, to.error);
    return c.json(await monthlyTotals(await owner(), from.data, to.data, category.data));
  });

  app.delete("/account", async (c) => {
    await db.delete(users).where(eq(users.id, await owner()));
    ownerId = undefined;
    return c.body(null, 204);
  });

  return app;
}
