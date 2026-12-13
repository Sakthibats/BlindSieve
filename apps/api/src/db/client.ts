import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/** A Drizzle database: postgres.js in the app, PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** Local Docker Postgres from docker-compose.yml. Hosted environments set DATABASE_URL. */
export const LOCAL_DATABASE_URL = "postgres://blindsieve:blindsieve@localhost:54329/blindsieve";

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? LOCAL_DATABASE_URL;
}

export function connect(url = databaseUrl()) {
  const client = postgres(url, { max: 5 });
  return { db: drizzle(client, { schema }) as unknown as Db, close: () => client.end() };
}
