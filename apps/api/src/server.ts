import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { connect } from "./db/client";

// No request logging: bodies hold transactions, and URLs stay free of statement data.
const port = Number(process.env.PORT ?? 8787);
const { db } = connect();
serve({ fetch: createApp(db).fetch, port }, () => {
  console.log(`BlindSieve API on http://localhost:${port}/api`);
});
