import { serve } from "@hono/node-server";
import { app } from "./app.js";

const port = Number(process.env.PORT ?? (process.env.SERVE_WEB === "1" ? 8080 : 3001));

async function main() {
  if (process.env.SERVE_WEB === "1") {
    const { startProduction } = await import("./production.js");
    await startProduction(port);
    return;
  }
  serve({ fetch: app.fetch, port }, (info) => {
    console.log(`[api] Live listening on http://localhost:${info.port}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
