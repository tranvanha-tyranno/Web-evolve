import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../server/index.js";

function startMockOpenAiServer() {
  const seenRequests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    seenRequests.push({
      url: req.url,
      auth: req.headers.authorization,
      body,
    });

    res.setHeader("Content-Type", "application/json");
    if (req.url !== "/v1/chat/completions") {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: { message: "Not found" } }));
      return;
    }
    if (req.headers.authorization !== "Bearer sk-test-secret-1234") {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: { message: "Invalid API key" } }));
      return;
    }

    // Minimal connection test
    if (!body.tools) {
      res.end(
        JSON.stringify({
          model: body.model,
          choices: [{ message: { role: "assistant", content: "OK" } }],
        }),
      );
      return;
    }

    // Round 1: ask Evolve server to execute quick_intake tool
    const hasToolResult = body.messages.some((m) => m.role === "tool");
    if (!hasToolResult) {
      res.end(
        JSON.stringify({
          model: body.model,
          choices: [
            {
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "call_intake_1",
                    type: "function",
                    function: {
                      name: "quick_intake",
                      arguments: JSON.stringify({
                        name: "Đỗ Hoàng Long",
                        condition: "Đau gối phải",
                        therapist: "KTV Bảo",
                        initialNote: { pain: 5, feedback: "Đau khi leo cầu thang" },
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
      return;
    }

    // Round 2: confirm after tool result
    const toolMsg = body.messages.find((m) => m.role === "tool");
    const toolData = JSON.parse(toolMsg.content);
    res.end(
      JSON.stringify({
        model: body.model,
        choices: [
          {
            message: {
              role: "assistant",
              content: `Đã tạo hồ sơ ${toolData.patient.name} (${toolData.patient.id}) thành công.`,
            },
          },
        ],
      }),
    );
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}/v1`,
        seenRequests,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function cookieFrom(res) {
  const list = res.headers.getSetCookie?.() || [];
  const match = list.find(
    (c) =>
      (c.startsWith("evolve_session=") || c.startsWith("__Host-evolve_session=")) &&
      !c.includes("Max-Age=0"),
  );
  return match ? match.split(";")[0] : "";
}

test("In-web AI Chat: admin config masking, RBAC, connection test, and OpenAI tool-calling loop", async (t) => {
  const mockAi = await startMockOpenAiServer();
  const dir = await mkdtemp(path.join(os.tmpdir(), "evolve-ai-"));
  const app = createAppServer({
    port: 0,
    host: "127.0.0.1",
    dbPath: path.join(dir, "ai.db"),
    staticDir: "",
    cookieSecure: "false",
    adminAccessCode: "nguyentanbao",
  });
  const addr = await app.listen();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  t.after(async () => {
    await app.close();
    await mockAi.close();
    await rm(dir, { recursive: true, force: true });
  });

  app.db.createCode({ label: "KTV", role: "physio", code: "physioai1" });

  const req = async (pathname, opts = {}) => {
    const res = await fetch(`${baseUrl}${pathname}`, {
      ...opts,
      headers: {
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(opts.headers || {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { res, json };
  };

  const adminLogin = await req("/api/auth/login", {
    method: "POST",
    body: { code: "nguyentanbao" },
  });
  const adminCookie = cookieFrom(adminLogin.res);

  const staffLogin = await req("/api/auth/login", {
    method: "POST",
    body: { code: "physioai1" },
  });
  const staffCookie = cookieFrom(staffLogin.res);

  // Initially not configured
  const st0 = await req("/api/ai/status", { headers: { Cookie: adminCookie } });
  assert.equal(st0.res.status, 200);
  assert.equal(st0.json.configured, false);

  // Physio cannot update AI config
  const forbiddenCfg = await req("/api/admin/ai-config", {
    method: "PUT",
    headers: { Cookie: staffCookie },
    body: { baseUrl: mockAi.baseUrl, apiKey: "sk-test-secret-1234", model: "gpt-test" },
  });
  assert.equal(forbiddenCfg.res.status, 403);

  // Admin saves config; GET masks API key
  const saved = await req("/api/admin/ai-config", {
    method: "PUT",
    headers: { Cookie: adminCookie },
    body: { baseUrl: mockAi.baseUrl, apiKey: "sk-test-secret-1234", model: "gpt-test" },
  });
  assert.equal(saved.res.status, 200);
  assert.equal(saved.json.configured, true);
  assert.equal(saved.json.apiKey, undefined);
  assert(saved.json.apiKeyHint.includes("••"));
  assert(!saved.json.apiKeyHint.includes("sk-test-secret-1234"));

  // Connection test works using stored key
  const testRes = await req("/api/admin/ai-config/test", {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: {},
  });
  assert.equal(testRes.res.status, 200);
  assert.equal(testRes.json.ok, true);

  // Physio can chat and trigger quick_intake tool calling
  const chatRes = await req("/api/ai/chat", {
    method: "POST",
    headers: { Cookie: staffCookie },
    body: {
      messages: [{ role: "user", content: "Tạo ca mới Đỗ Hoàng Long đau gối phải 5/10" }],
      currentPatientId: "EV-DEMO-FOOTBALL",
    },
  });
  assert.equal(chatRes.res.status, 200);
  assert.equal(chatRes.json.dataChanged, true);
  assert.equal(chatRes.json.toolEvents.length, 1);
  assert.equal(chatRes.json.toolEvents[0].name, "quick_intake");
  assert.equal(chatRes.json.toolEvents[0].ok, true);
  assert.match(chatRes.json.reply, /Đỗ Hoàng Long/);

  // Verify persisted in SQLite and audited
  const patients = app.db.getData().data.patients;
  assert(patients.some((p) => p.name === "Đỗ Hoàng Long"));
  const audits = app.db.listAudit(20).map((l) => l.action);
  assert(audits.includes("ai_config_update"));
  assert(audits.includes("mcp.quick_intake"));
});
