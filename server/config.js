import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

function loadDotEnv(filePath = path.resolve(".env")) {
  if (!existsSync(filePath)) return;
  try {
    const content = readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      if (!key || Object.hasOwn(process.env, key)) continue;
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  } catch {
    // Ignore unreadable .env file and rely on process.env / defaults.
  }
}

export function loadConfig(overrides = {}) {
  loadDotEnv();
  const env = process.env;
  const cookieSecureRaw = (
    overrides.cookieSecure ??
    env.COOKIE_SECURE ??
    "auto"
  )
    .toString()
    .toLowerCase();
  const cookieSecure = ["true", "false", "auto"].includes(cookieSecureRaw)
    ? cookieSecureRaw
    : "auto";
  return {
    port: Number(overrides.port ?? env.PORT ?? 18473),
    host: overrides.host ?? env.HOST ?? "0.0.0.0",
    dbPath: overrides.dbPath ?? env.DB_PATH ?? path.resolve("data/evolve.db"),
    adminAccessCode:
      overrides.adminAccessCode ?? env.ADMIN_ACCESS_CODE ?? "nguyentanbao",
    cookieSecure,
    sessionTtlHours: Number(
      overrides.sessionTtlHours ?? env.SESSION_TTL_HOURS ?? 168,
    ),
    maxBodyBytes: Number(
      overrides.maxBodyBytes ?? env.MAX_BODY_BYTES ?? 10 * 1024 * 1024,
    ),
    trustProxy:
      overrides.trustProxy !== undefined
        ? Boolean(overrides.trustProxy)
        : env.TRUST_PROXY === "true",
    staticDir:
      overrides.staticDir !== undefined
        ? overrides.staticDir
        : env.STATIC_DIR !== undefined
          ? env.STATIC_DIR
          : path.resolve("dist"),
    rateLimitWindowMs: Number(
      overrides.rateLimitWindowMs ?? 15 * 60 * 1000,
    ),
    rateLimitMaxAttempts: Number(overrides.rateLimitMaxAttempts ?? 10),
  };
}
