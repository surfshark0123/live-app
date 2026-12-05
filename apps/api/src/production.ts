import path from "node:path";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { getRequestListener } from "@hono/node-server";
import next from "next";
import { app } from "./app.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function startProduction(port: number) {
  const webDir = process.env.WEB_DIR
    ? path.resolve(process.env.WEB_DIR)
    : path.resolve(HERE, "../../web");

  const nextApp = next({
    dev: process.env.NODE_ENV !== "production" && process.env.NEXT_DEV === "1",
    dir: webDir,
    hostname: "0.0.0.0",
    port,
  });
  await nextApp.prepare();
  const handle = nextApp.getRequestHandler();
  const apiListener = getRequestListener(app.fetch);

  const server = createServer((req, res) => {
    const url = req.url ?? "/";
    const pathOnly = url.split("?")[0] ?? "/";
    if (
      pathOnly === "/health" ||
      pathOnly === "/v1" ||
      pathOnly.startsWith("/v1/")
    ) {
      return apiListener(req, res);
    }
    return handle(req, res);
  });

  await new Promise<void>((resolve, reject) => {
    server.listen(port, "0.0.0.0", () => resolve());
    server.on("error", reject);
  });

  console.log(`[live] listening on http://0.0.0.0:${port} (web + api)`);
}
