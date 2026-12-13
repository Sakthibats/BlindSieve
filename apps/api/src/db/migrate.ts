import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connect } from "./client";
import { seed } from "./seed";

// Applies migrations in ./drizzle, then adds categories and built-in rules.
const { db, close } = connect();
await migrate(db as never, { migrationsFolder: new URL("../../drizzle", import.meta.url).pathname });
await seed(db);
await close();
console.log("Database migrated and seeded");
