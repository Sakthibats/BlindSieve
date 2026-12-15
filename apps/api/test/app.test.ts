import { PGlite } from "@electric-sql/pglite";
import type {
  Category,
  MonthlyTotal,
  RuleResult,
  StatementSummary,
  Transaction,
  Upload,
  UploadResult,
} from "@blindsieve/shared";
import { isNotNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import type { Db } from "../src/db/client";
import * as schema from "../src/db/schema";
import { seed } from "../src/db/seed";

// One in-memory Postgres (PGlite) with the real migrations and seed data. Each test starts with
// no users, so no statements or transactions either.
async function migratedDb() {
  const db = drizzle(new PGlite(), { schema }) as unknown as Db;
  await migrate(db as never, { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
  await seed(db);
  return db;
}

type App = ReturnType<typeof createApp>;

// Made-up statement rows.
const upload: Upload = {
  issuer: "hsbc-sg",
  cardLabel: "Everyday card",
  periodStart: "2026-10-08",
  periodEnd: "2026-11-07",
  rows: [
    { date: "2026-10-12", description: "KOPI CORNER PTE LTD", amountMinor: 850, currency: "SGD" },
    { date: "2026-10-17", description: "GRAB *FOOD", amountMinor: 2340, currency: "SGD" },
    { date: "2026-10-17", description: "GRAB *RIDE", amountMinor: 1200, currency: "SGD" },
    { date: "2026-10-17", description: "GRAB *RIDE", amountMinor: 1200, currency: "SGD" },
    { date: "2026-10-25", description: "OCBC VISA DIRECT SG", amountMinor: -30000, currency: "SGD" },
    { date: "2026-11-02", description: "FAIRMART SUPERSTORE", amountMinor: 121575, currency: "SGD" },
    { date: "2026-11-03", description: "NTUC FAIRPRICE", amountMinor: 4560, currency: "SGD" },
  ],
};

async function call<T>(app: App, method: string, path: string, body?: unknown) {
  const response = await app.request(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as T, text };
}

async function categoryNames(app: App) {
  const { body } = await call<Category[]>(app, "GET", "/api/categories");
  return new Map(body.map((c) => [c.id, c.name]));
}

describe("API", () => {
  let db: Db;
  let app: App;
  beforeAll(async () => {
    db = await migratedDb();
  });
  beforeEach(async () => {
    await db.execute(sql`delete from users`);
    app = createApp(db);
  });

  it("stores an upload and categorises each row", async () => {
    const result = await call<UploadResult>(app, "POST", "/api/statements", upload);
    expect(result.status).toBe(201);
    expect(result.body).toMatchObject({ inserted: 7 });

    const names = await categoryNames(app);
    const october = await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10");
    expect(october.body.map((t) => [t.description, names.get(t.categoryId!)])).toEqual([
      ["KOPI CORNER PTE LTD", "Other"],
      ["GRAB *FOOD", "Dining"],
      ["GRAB *RIDE", "Transport"],
      ["GRAB *RIDE", "Transport"],
      ["OCBC VISA DIRECT SG", "Payments and credits"],
    ]);
  });

  it.each([
    ["the same statement", upload],
    ["the same statement under another card name", { ...upload, cardLabel: "Renamed card" }],
    ["the same rows in another order", { ...upload, rows: [...upload.rows].reverse() }],
    ["another statement for the same card and period", { ...upload, rows: upload.rows.slice(1) }],
  ])("refuses %s once it is saved", async (_, again) => {
    await call(app, "POST", "/api/statements", upload);
    expect((await call(app, "POST", "/api/statements", again)).status).toBe(409);
    const october = await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10");
    expect(october.body).toHaveLength(5);
  });

  it("accepts a different card with the same period", async () => {
    await call(app, "POST", "/api/statements", upload);
    const other = { ...upload, cardLabel: "Travel card", rows: upload.rows.slice(0, 2) };
    expect((await call(app, "POST", "/api/statements", other)).status).toBe(201);
  });

  it("lists statements with their count and total", async () => {
    const { body: saved } = await call<UploadResult>(app, "POST", "/api/statements", upload);
    const { body } = await call<StatementSummary[]>(app, "GET", "/api/statements");
    expect(body).toEqual([
      {
        id: saved.statementId,
        issuer: "hsbc-sg",
        cardLabel: "Everyday card",
        periodStart: "2026-10-08",
        periodEnd: "2026-11-07",
        uploadedAt: expect.any(String),
        transactionCount: 7,
        totalMinor: 850 + 2340 + 1200 + 1200 - 30000 + 121575 + 4560,
        userCategorised: 0,
      },
    ]);
  });

  it("lists one statement's rows and counts categories the user changed", async () => {
    const { body: saved } = await call<UploadResult>(app, "POST", "/api/statements", upload);
    const rows = await call<Transaction[]>(app, "GET", `/api/statements/${saved.statementId}/transactions`);
    expect(rows.body).toHaveLength(7);

    await call(app, "PATCH", `/api/transactions/${rows.body[0].id}`, { categoryId: 1 });
    const { body } = await call<StatementSummary[]>(app, "GET", "/api/statements");
    expect(body[0].userCategorised).toBe(1);

    const missing = "00000000-0000-4000-8000-000000000000";
    expect((await call<Transaction[]>(app, "GET", `/api/statements/${missing}/transactions`)).body).toEqual([]);
  });

  it("deletes a statement with its transactions, and it can then be uploaded again as new", async () => {
    const { body: first } = await call<UploadResult>(app, "POST", "/api/statements", upload);
    const other = { ...upload, cardLabel: "Travel card", rows: upload.rows.slice(0, 1) };
    await call(app, "POST", "/api/statements", other);

    expect((await call(app, "DELETE", `/api/statements/${first.statementId}`)).status).toBe(204);
    const statements = await call<StatementSummary[]>(app, "GET", "/api/statements");
    expect(statements.body.map((s) => s.cardLabel)).toEqual(["Travel card"]);
    const october = await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10");
    expect(october.body.map((t) => t.description)).toEqual(["KOPI CORNER PTE LTD"]);
    const monthly = await call<MonthlyTotal[]>(app, "GET", "/api/analytics/monthly?from=2026-10&to=2026-11");
    expect(monthly.body.map((m) => m.amountMinor)).toEqual([850]);

    const again = await call<UploadResult>(app, "POST", "/api/statements", upload);
    expect(again.status).toBe(201);
    expect(again.body.statementId).not.toBe(first.statementId);
  });

  it("refuses to delete a statement that doesn't exist", async () => {
    const missing = "00000000-0000-4000-8000-000000000000";
    expect((await call(app, "DELETE", `/api/statements/${missing}`)).status).toBe(404);
    expect((await call(app, "DELETE", "/api/statements/not-an-id")).status).toBe(400);
  });

  it.each([
    ["an extra top-level field", { ...upload, cardNumber: "4000123456789010" }],
    ["an extra row field", { ...upload, rows: [{ ...upload.rows[0], cardholder: "JANE" }] }],
    ["a card number in a description", { ...upload, rows: [{ ...upload.rows[0], description: "REFUND 4000 1234 5678 9010" }] }],
    ["a long number in a description", { ...upload, rows: [{ ...upload.rows[0], description: "TRANSFER 98765432" }] }],
    ["a long number in the card name", { ...upload, cardLabel: "Card 40001234" }],
    ["a fractional amount", { ...upload, rows: [{ ...upload.rows[0], amountMinor: 8.5 }] }],
  ])("rejects %s without echoing it", async (_, body) => {
    const result = await call(app, "POST", "/api/statements", body);
    expect(result.status).toBe(400);
    expect(result.text).not.toMatch(/4000|JANE|98765432|40001234/);
    const october = await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10");
    expect(october.body).toHaveLength(0);
  });

  it("lets the user change a category", async () => {
    await call(app, "POST", "/api/statements", upload);
    const names = await categoryNames(app);
    const dining = [...names].find(([, name]) => name === "Dining")![0];
    const [kopi] = (await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10")).body;

    const patch = await call(app, "PATCH", `/api/transactions/${kopi.id}`, { categoryId: dining });
    expect(patch.status).toBe(204);
    const [after] = (await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10")).body;
    expect(after).toMatchObject({ categoryId: dining, categorySource: "user" });
  });

  it("refuses unknown transactions and categories", async () => {
    await call(app, "POST", "/api/statements", upload);
    const [row] = (await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10")).body;
    const missing = "00000000-0000-4000-8000-000000000000";
    expect((await call(app, "PATCH", `/api/transactions/${missing}`, { categoryId: 1 })).status).toBe(404);
    expect((await call(app, "PATCH", `/api/transactions/${row.id}`, { categoryId: 9999 })).status).toBe(400);
    expect((await call(app, "PATCH", `/api/transactions/${row.id}`, { categoryId: 1, note: "x" })).status).toBe(400);
  });

  it("saves a rule, sorts past rows with it unless chosen by hand, and uses it on later uploads", async () => {
    await call(app, "POST", "/api/statements", upload);
    const names = await categoryNames(app);
    const id = (name: string) => [...names].find(([, n]) => n === name)![0];
    const before = (await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10")).body;
    const food = before.find((t) => t.description === "GRAB *FOOD")!;
    await call(app, "PATCH", `/api/transactions/${food.id}`, { categoryId: id("Shopping") });

    const saved = await call<RuleResult>(app, "POST", "/api/rules", { pattern: " grab ", categoryId: id("Travel") });
    expect(saved.status).toBe(201);
    expect(saved.body).toEqual({ recategorised: 2 });
    const october = await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10");
    expect(october.body.map((t) => [t.description, names.get(t.categoryId!), t.categorySource])).toEqual([
      ["KOPI CORNER PTE LTD", "Other", "rule"],
      ["GRAB *FOOD", "Shopping", "user"],
      ["GRAB *RIDE", "Travel", "rule"],
      ["GRAB *RIDE", "Travel", "rule"],
      ["OCBC VISA DIRECT SG", "Payments and credits", "rule"],
    ]);

    const later = {
      ...upload,
      periodStart: "2026-11-08",
      periodEnd: "2026-12-07",
      rows: [{ date: "2026-11-20", description: "GRAB *RIDE", amountMinor: 900, currency: "SGD" }],
    };
    await call(app, "POST", "/api/statements", later);
    const november = await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-11");
    const ride = november.body.find((t) => t.description === "GRAB *RIDE")!;
    expect(names.get(ride.categoryId!)).toBe("Travel");
  });

  it("changes a rule's category when the same pattern is saved again", async () => {
    await call(app, "POST", "/api/statements", upload);
    const names = await categoryNames(app);
    const id = (name: string) => [...names].find(([, n]) => n === name)![0];

    await call(app, "POST", "/api/rules", { pattern: "KOPI CORNER", categoryId: id("Dining") });
    const again = await call<RuleResult>(app, "POST", "/api/rules", { pattern: "kopi corner", categoryId: id("Groceries") });
    expect(again.body).toEqual({ recategorised: 1 });
    const [kopi] = (await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10")).body;
    expect(names.get(kopi.categoryId!)).toBe("Groceries");
    const saved = await db.select().from(schema.rules).where(isNotNull(schema.rules.userId));
    expect(saved.map((r) => r.pattern)).toEqual(["KOPI CORNER"]);
  });

  it.each([
    ["a pattern under 3 characters", { pattern: "AB", categoryId: 1 }],
    ["a pattern with a long number", { pattern: "PAYNOW 98765432", categoryId: 1 }],
    ["an unknown category", { pattern: "KOPI", categoryId: 9999 }],
    ["an unexpected field", { pattern: "KOPI", categoryId: 1, note: "x" }],
  ])("refuses a rule with %s", async (_, body) => {
    const result = await call(app, "POST", "/api/rules", body);
    expect(result.status).toBe(400);
    expect(result.text).not.toMatch(/98765432/);
    expect(await db.select().from(schema.rules).where(isNotNull(schema.rules.userId))).toEqual([]);
  });

  it("totals spending by month and category", async () => {
    await call(app, "POST", "/api/statements", upload);
    const names = await categoryNames(app);
    const monthly = await call<MonthlyTotal[]>(app, "GET", "/api/analytics/monthly?from=2026-10&to=2026-11");
    const named = monthly.body.map((m) => [m.month, names.get(m.categoryId!), m.amountMinor]);
    expect(named).toEqual(
      expect.arrayContaining([
        ["2026-10", "Transport", 2400],
        ["2026-10", "Payments and credits", -30000],
        ["2026-11", "Groceries", 4560],
        ["2026-11", "Other", 121575],
      ]),
    );

    const transport = [...names].find(([, name]) => name === "Transport")![0];
    const trend = await call<MonthlyTotal[]>(app, "GET", `/api/analytics/trends?category=${transport}&from=2026-01&to=2026-12`);
    expect(trend.body).toEqual([{ month: "2026-10", categoryId: transport, amountMinor: 2400 }]);
  });

  it("rejects malformed months", async () => {
    expect((await call(app, "GET", "/api/transactions?month=2026-13")).status).toBe(400);
    expect((await call(app, "GET", "/api/analytics/monthly?from=2026-10")).status).toBe(400);
  });

  it("deletes the account and everything in it", async () => {
    await call(app, "POST", "/api/statements", upload);
    expect((await call(app, "DELETE", "/api/account")).status).toBe(204);
    const october = await call<Transaction[]>(app, "GET", "/api/transactions?month=2026-10");
    expect(october.body).toEqual([]);
  });
});
