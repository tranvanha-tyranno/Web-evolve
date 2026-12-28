import readline from "node:readline";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db.js";
import { createMcpHandler } from "./mcp.js";

function writeResponse(payload) {
  process.stdout.write(JSON.stringify(payload) + "\n");
}

function logErr(msg) {
  process.stderr.write(`[evolve-mcp] ${msg}\n`);
}

async function runRemoteProxy(baseUrl, accessCode) {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/mcp`;
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...(accessCode ? { Authorization: `Bearer ${accessCode}` } : {}),
  };

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      writeResponse({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      continue;
    }

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(parsed),
      });
      if (res.status === 202) continue;
      const text = await res.text();
      if (!res.ok) {
        let message = `HTTP ${res.status}`;
        try {
          const errJson = JSON.parse(text);
          if (errJson?.error?.message) message = errJson.error.message;
          else if (typeof errJson?.error === "string") message = errJson.error;
        } catch {
          // Keep HTTP status message.
        }
        if (parsed?.id !== undefined) {
          writeResponse({
            jsonrpc: "2.0",
            id: parsed.id,
            error: { code: -32000, message },
          });
        } else {
          logErr(message);
        }
        continue;
      }
      if (text.trim()) {
        process.stdout.write(text.trim() + "\n");
      }
    } catch (err) {
      if (parsed?.id !== undefined) {
        writeResponse({
          jsonrpc: "2.0",
          id: parsed.id,
          error: {
            code: -32000,
            message: err?.message || "Failed to reach Evolve MCP server.",
          },
        });
      } else {
        logErr(err?.message || "Remote request error.");
      }
    }
  }
}

async function runLocalDb() {
  const config = loadConfig();
  const db = openDatabase(config);
  const mcp = createMcpHandler({ db });
  const envCode = (process.env.EVOLVE_ACCESS_CODE || "").trim();

  let actor;
  if (envCode) {
    const user = db.authenticateCode(envCode);
    if (!user) {
      db.close();
      logErr("Invalid EVOLVE_ACCESS_CODE for local MCP server.");
      process.exit(1);
    }
    actor = {
      codeId: user.id,
      label: `${user.label} (stdio)`,
      role: user.role,
      ip: "stdio",
    };
  } else {
    actor = {
      codeId: "local_stdio",
      label: "Local MCP (stdio)",
      role: "admin",
      ip: "stdio",
    };
  }

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  try {
    for await (const line of rl) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        writeResponse({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        });
        continue;
      }

      if (Array.isArray(parsed)) {
        const responses = parsed
          .map((item) => mcp.handleMessage(item, actor))
          .filter(Boolean);
        if (responses.length) writeResponse(responses);
      } else {
        const response = mcp.handleMessage(parsed, actor);
        if (response) writeResponse(response);
      }
    }
  } finally {
    db.close();
  }
}

const remoteUrl = (process.env.EVOLVE_URL || "").trim();
if (remoteUrl) {
  await runRemoteProxy(remoteUrl, (process.env.EVOLVE_ACCESS_CODE || "").trim());
} else {
  await runLocalDb();
}
