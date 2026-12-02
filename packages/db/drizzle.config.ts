import { defineConfig } from "drizzle-kit";

/** Local: SQLite. Deploy: switch dialect/url to Postgres. */
export default defineConfig({
  schema: "./src/schema.ts",
  out: "./drizzle",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.DATABASE_URL?.replace(/^file:/, "") ?? "./data/local.db",
  },
});
