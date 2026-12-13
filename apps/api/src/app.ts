import {
  UploadSchema,
  type Category,
  type MonthlyTotal,
  type Transaction,
  type UploadResult,
} from "@blindsieve/shared";
import { createHash } from "node:crypto";
import { and, asc, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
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

function firstDayOf(month: string): string {
  return `${month}-01`;
}

function firstDayAfter(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, "0")}-01`;
}

/** The same row in the same statement always hashes the same, so re-uploads add nothing. */
function fingerprint(issuer: string, cardLabel: string, row: z.infer<typeof UploadSchema>["rows"][number], occurrence: number) {
  return createHash("sha256")
    .update([issuer, cardLabel, row.date, row.description, row.amountMinor, row.currency, occurrence].join("|"))
    .digest("hex");
}

/** Validation errors name the field and the problem, never the submitted value. */
function invalid(c: Context, error: z.ZodError) {
  return c.json(
    { error: "invalid", issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
    400,
  );
}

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
      const [statement] = await tx
        .insert(statements)
        .values({
          userId,
          issuer: upload.issuer,
          cardLabel: upload.cardLabel,
          periodStart: upload.periodStart,
          periodEnd: upload.periodEnd,
        })
        .onConflictDoUpdate({
          target: [statements.userId, statements.issuer, statements.cardLabel, statements.periodEnd],
          set: { uploadedAt: sql`now()` },
        })
        .returning({ id: statements.id });

      const ordered = orderRules(
        await tx
          .select()
          .from(rules)
          .where(or(isNull(rules.userId), eq(rules.userId, userId))),
      );
      const fallbacks = await fallbackCategories(tx as unknown as Db);
      const seen = new Map<string, number>();
      const values = upload.rows.map((row) => {
        const key = [row.date, row.description, row.amountMinor, row.currency].join("|");
        const occurrence = seen.get(key) ?? 0;
        seen.set(key, occurrence + 1);
        return {
          userId,
          statementId: statement.id,
          date: row.date,
          description: row.description,
          amountMinor: row.amountMinor,
          currency: row.currency,
          categoryId: categorise(row.description, row.amountMinor, ordered, fallbacks),
          categorySource: "rule" as const,
          fingerprint: fingerprint(upload.issuer, upload.cardLabel, row, occurrence),
        };
      });
      const inserted = await tx
        .insert(transactions)
        .values(values)
        .onConflictDoNothing({ target: [transactions.userId, transactions.fingerprint] })
        .returning({ id: transactions.id });

      const body: UploadResult = {
        statementId: statement.id,
        inserted: inserted.length,
        duplicates: values.length - inserted.length,
      };
      return body;
    });
    return c.json(result, 201);
  });

  app.get("/transactions", async (c) => {
    const month = Month.safeParse(c.req.query("month"));
    if (!month.success) return invalid(c, month.error);
    const userId = await owner();
    const rows: Transaction[] = await db
      .select({
        id: transactions.id,
        date: transactions.date,
        description: transactions.description,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        categoryId: transactions.categoryId,
        categorySource: transactions.categorySource,
      })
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
