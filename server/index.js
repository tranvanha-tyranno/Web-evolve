import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db.js";
import { createRequestHandler } from "./routes.js";

export function createAppServer(overrides = {}) {
  const config = loadConfig(overrides);
  const db = openDatabase(config);
  const handler = createRequestHandler({ db, config });
  const server = http.createServer(handler);

  const purgeTimer = setInterval(() => {
    try {
      db.purgeExpiredSessions();
    } catch {
      // Ignore cleanup error during shutdown.
    }
  }, 60 * 60 * 1000);
  purgeTimer.unref?.();

  return {
    server,
    db,
    config,
    listen(port = config.port, host = config.host) {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.off("error", reject);
          resolve(server.address());
        });
      });
    },
    close() {
      clearInterval(purgeTimer);
      return new Promise((resolve) => {
        server.close(() => {
          try {
            db.close();
          } catch {
            // Already closed.
          }
          resolve();
        });
      });
    },
  };
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const app = createAppServer();
  const addr = await app.listen();
  const host = typeof addr === "string" ? addr : `${addr.address}:${addr.port}`;
  console.log(`Evolve server listening on http://${host}`);

  const shutdown = async (signal) => {
    console.log(`Received ${signal}, shutting down...`);
    await app.close();
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}
