import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../server/index.js";

function spawnStdio(env = {}) {
  const child = spawn(process.execPath, ["server/mcp-stdio.js"], {
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buffer = "";
  const waiters = new Map();
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
  });
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const msg = JSON.parse(trimmed);
      const resolve = waiters.get(msg.id);
      if (resolve) {
        waiters.delete(msg.id);
        resolve(msg);
      }
    }
  });
  return {
    send(msg) {
      return new Promise((resolve, reject) => {
        if (msg.id !== undefined) waiters.set(msg.id, resolve);
        child.stdin.write(JSON.stringify(msg) + "\n", (err) => {
          if (err) reject(err);
          else if (msg.id === undefined) resolve(null);
        });
      });
    },
    stderr: () => stderr,
    close() {
      child.stdin.end();
      return new Promise((resolve) => child.on("exit", () => resolve()));
    },
  };
}

test("MCP Streamable HTTP /mcp: auth, protocol, 13 tools, clinical workflow, RBAC, audit, and stdio modes", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "evolve-mcp-"));
  const dbPath = path.join(dir, "mcp.db");
  const app = createAppServer({
    port: 0,
    host: "127.0.0.1",
    dbPath,
    staticDir: "",
    cookieSecure: "false",
    adminAccessCode: "nguyentanbao",
    rateLimitMaxAttempts: 20,
  });
  const addr = await app.listen();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const mcpUrl = `${baseUrl}/mcp`;

  t.after(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  // Create a dedicated physio code for RBAC verification
  const staff = app.db.createCode({
    label: "AI Physio",
    role: "physio",
    code: "aiphysio1",
  });
  assert(staff.id);

  const postMcp = async (body, token) => {
    const res = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    return { res, json: text ? JSON.parse(text) : null };
  };

  // GET /mcp -> 405 Method Not Allowed
  {
    const res = await fetch(mcpUrl, { method: "GET" });
    assert.equal(res.status, 405);
  }

  // Missing / invalid Bearer -> 401
  {
    const r1 = await postMcp({ jsonrpc: "2.0", id: 1, method: "ping" });
    assert.equal(r1.res.status, 401);
    const r2 = await postMcp({ jsonrpc: "2.0", id: 1, method: "ping" }, "wrong-token");
    assert.equal(r2.res.status, 401);
  }

  // Initialize, notification, ping, tools/list, resources
  let reqId = 1;
  const callRpc = async (method, params, token = "nguyentanbao") => {
    const id = reqId++;
    const { res, json } = await postMcp({ jsonrpc: "2.0", id, method, params }, token);
    assert.equal(res.status, 200);
    assert.equal(json.id, id);
    assert.equal(json.error, undefined);
    return json.result;
  };
  const callTool = async (name, args = {}, token = "nguyentanbao") => {
    const result = await callRpc("tools/call", { name, arguments: args }, token);
    return result;
  };

  const init = await callRpc("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "test-client", version: "1.0.0" },
  });
  assert.equal(init.serverInfo.name, "evolve-clinical-notes");
  assert.equal(init.protocolVersion, "2025-03-26");

  const notif = await postMcp(
    { jsonrpc: "2.0", method: "notifications/initialized" },
    "nguyentanbao",
  );
  assert.equal(notif.res.status, 202);

  await callRpc("ping");

  const listTools = await callRpc("tools/list");
  assert.equal(listTools.tools.length, 16);

  const listPrompts = await callRpc("prompts/list");
  assert.equal(listPrompts.prompts.length, 3);
  const intakePrompt = await callRpc("prompts/get", {
    name: "quick_intake_from_text",
    arguments: { rawText: "Bệnh nhân mới Lê Văn Nam đau vai phải 6/10" },
  });
  assert.match(intakePrompt.messages[0].content.text, /quick_intake/);

  const listResources = await callRpc("resources/list");
  assert.equal(listResources.resources.length, 2);
  const catalogRes = await callRpc("resources/read", { uri: "evolve://catalog" });
  assert.match(catalogRes.contents[0].text, /Pain Management/);

  // Clinical workflow via MCP tools
  const catalog = await callTool("get_clinical_catalog");
  assert.equal(catalog.isError, false);
  assert.equal(catalog.structuredContent.phases.length, 6);

  const created = await callTool("create_patient", {
    code: "BN-AI-01",
    name: "Trần Thị Bình",
    condition: "Đau cổ vai gáy",
    therapist: "KTV Bảo",
    phaseKeys: ["pain", "mobility"],
    goals: "Xoay cổ không đau",
  });
  assert.equal(created.isError, false);
  assert.equal(created.structuredContent.patient.id, "BN-AI-01");

  const updatedPatient = await callTool("update_patient", {
    patientId: "BN-AI-01",
    goals: "Xoay cổ 70 độ không đau",
  });
  assert.equal(updatedPatient.isError, false);
  assert.equal(updatedPatient.structuredContent.patient.goals, "Xoay cổ 70 độ không đau");

  const planRes = await callTool("update_rehab_plan", {
    patientId: "BN-AI-01",
    phaseKeys: ["pain", "mobility", "strength"],
    enableMaintenance: true,
    schedules: [
      { phaseKey: "pain", frequency: 3, start: "2026-12-01", end: "2026-12-14" },
    ],
  });
  assert.equal(planRes.isError, false);
  const painPhase = planRes.structuredContent.phases.find((p) => p.key === "pain");
  assert.equal(painPhase.plannedVisits, 6);

  const progRes = await callTool("create_or_update_program", {
    patientId: "BN-AI-01",
    phaseKey: "pain",
    name: "Giãn cơ cổ",
    exercises: [{ name: "Chin tuck", set: "3", rep: "10", freq: "Hàng ngày" }],
  });
  assert.equal(progRes.isError, false);
  const programId = progRes.structuredContent.program.id;

  const trackRes = await callTool("record_exercise_tracking", {
    patientId: "BN-AI-01",
    phaseKey: "pain",
    programId,
    date: "2026-12-02",
    note: "Tập tốt, không tăng đau",
    entries: [{ exerciseName: "Chin tuck", actual: "3×10", state: "Hoàn thành" }],
  });
  assert.equal(trackRes.isError, false);
  assert.equal(trackRes.structuredContent.tracking.note, "Tập tốt, không tăng đau");

  const note1 = await callTool("create_or_update_note", {
    patientId: "BN-AI-01",
    type: "initial",
    date: "2026-12-01",
    pain: 7,
    feedback: "Đau khi xoay cổ phải",
    objective: [{ kind: "ROM", name: "Xoay cổ", side: "Phải", value: "45" }],
  });
  assert.equal(note1.isError, false);
  assert.equal(note1.structuredContent.savedAs, "note");
  assert.equal(note1.structuredContent.note.objective[0].unit, "độ");

  const note2 = await callTool("create_or_update_note", {
    patientId: "BN-AI-01",
    type: "follow",
    phaseKey: "pain",
    date: "2026-12-05",
    pain: 4,
    objective: [{ kind: "ROM", name: "Xoay cổ", side: "Phải", value: "60" }],
  });
  assert.equal(note2.isError, false);

  const draft = await callTool("create_or_update_note", {
    patientId: "BN-AI-01",
    type: "assess",
    phaseKey: "pain",
    date: "2026-12-06",
    assessment: "Nháp do AI gợi ý",
    saveAsDraft: true,
  });
  assert.equal(draft.isError, false);
  assert.equal(draft.structuredContent.savedAs, "draft");

  const metrics = await callTool("get_metrics_summary", { patientId: "BN-AI-01" });
  assert.equal(metrics.isError, false);
  const nprs = metrics.structuredContent.metrics.find((m) => m.key === "nprs");
  const rom = metrics.structuredContent.metrics.find((m) => m.label.includes("Xoay cổ"));
  assert.equal(nprs.delta, -3);
  assert.equal(rom.delta, 15);

  const phaseRes = await callTool("update_phase", {
    patientId: "BN-AI-01",
    phaseKey: "pain",
    goal: "NPRS <= 3",
  });
  assert.equal(phaseRes.isError, false);
  assert.equal(phaseRes.structuredContent.phase.goal, "NPRS <= 3");

  // Completing phase without End-of-Phase Report is rejected
  const badComplete = await callTool("update_phase", {
    patientId: "BN-AI-01",
    phaseKey: "pain",
    status: "Hoàn thành",
  });
  assert.equal(badComplete.isError, true);

  // RBAC: physio code cannot delete_patient; admin can
  const staffDelete = await callTool(
    "delete_patient",
    { patientId: "BN-AI-01" },
    "aiphysio1",
  );
  assert.equal(staffDelete.isError, true);
  assert.match(staffDelete.content[0].text, /quản trị viên/i);

  // Audit logs record MCP actions
  const auditActions = app.db.listAudit(50).map((l) => l.action);
  for (const expected of [
    "mcp.create_patient",
    "mcp.update_rehab_plan",
    "mcp.create_or_update_note",
    "mcp.record_exercise_tracking",
  ]) {
    assert(auditActions.includes(expected), `missing audit ${expected}`);
  }

  // Stdio mode 1: Remote VPS Proxy
  const remoteStdio = spawnStdio({
    EVOLVE_URL: baseUrl,
    EVOLVE_ACCESS_CODE: "nguyentanbao",
  });
  try {
    const rInit = await remoteStdio.send({
      jsonrpc: "2.0",
      id: 10,
      method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "stdio", version: "1" } },
    });
    assert.equal(rInit.result.serverInfo.name, "evolve-clinical-notes");
    const rList = await remoteStdio.send({
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "list_patients", arguments: { search: "BN-AI-01" } },
    });
    assert.equal(rList.result.structuredContent.count, 1);
  } finally {
    await remoteStdio.close();
  }

  // Admin deletes BN-AI-01 via HTTP /mcp
  const adminDelete = await callTool("delete_patient", { patientId: "BN-AI-01" });
  assert.equal(adminDelete.isError, false);
  assert.equal(adminDelete.structuredContent.deletedId, "BN-AI-01");

  // Fast-entry flow: quick_intake -> quick_followup (fuzzy Vietnamese query) -> batch_import_notes
  const intake = await callTool("quick_intake", {
    name: "Phạm Minh Khôi",
    condition: "Căng cơ gân kheo phải",
    therapist: "KTV Bảo",
    phaseCount: 3,
    schedules: [
      { phaseKey: "pain", frequency: 2, start: "2026-12-01", end: "2026-12-14" },
    ],
    program: {
      name: "Phục hồi gân kheo",
      exercises: [{ name: "Nordic curl nhẹ", set: "3", rep: "6", freq: "2 lần/tuần" }],
    },
    initialNote: {
      date: "2026-12-01",
      pain: 6,
      feedback: "Căng sau chạy nhanh",
      objective: [{ kind: "ROM", name: "SLR", side: "Phải", value: "55" }],
    },
  });
  assert.equal(intake.isError, false);
  const quickId = intake.structuredContent.patient.id;
  assert.match(quickId, /^EV-\d+/);
  assert.equal(intake.structuredContent.phases.length, 3);
  assert.equal(intake.structuredContent.program.name, "Phục hồi gân kheo");

  const followup = await callTool("quick_followup", {
    patientQuery: "pham minh khoi",
    date: "2026-12-05",
    pain: 3,
    feedback: "Đỡ căng rõ rệt",
    objective: [{ kind: "ROM", name: "SLR", side: "Phải", value: "70" }],
    tracking: [
      {
        programName: "gan kheo",
        note: "Tốt",
        entries: [{ exerciseName: "nordic", actual: "3×6", state: "Hoàn thành" }],
      },
    ],
  });
  assert.equal(followup.isError, false);
  assert.equal(followup.structuredContent.patientId, quickId);
  assert.equal(followup.structuredContent.trackingUpdated.length, 1);
  assert.equal(
    followup.structuredContent.metricsDelta.find((m) => m.key === "nprs").delta,
    -3,
  );
  assert.equal(
    followup.structuredContent.metricsDelta.find((m) => m.label.includes("SLR")).delta,
    15,
  );
  assert.equal(app.db.getData().data.selected, quickId);

  const batch = await callTool("batch_import_notes", {
    patientId: quickId,
    notes: [
      { type: "follow", phaseKey: "pain", date: "2026-12-08", pain: 2, feedback: "Chạy bộ nhẹ OK" },
      { type: "assess", phaseKey: "pain", date: "2026-12-10", pain: 1, assessment: "Sẵn sàng sang giai đoạn 2" },
    ],
  });
  assert.equal(batch.isError, false);
  assert.equal(batch.structuredContent.importedCount, 2);

  // Clean up quick_intake patient
  const delQuick = await callTool("delete_patient", { patientId: quickId });
  assert.equal(delQuick.isError, false);

  // Stdio mode 2: Direct Local SQLite DB
  const localStdio = spawnStdio({
    EVOLVE_URL: "",
    DB_PATH: dbPath,
  });
  try {
    const lPing = await localStdio.send({
      jsonrpc: "2.0",
      id: 20,
      method: "tools/call",
      params: { name: "list_patients", arguments: {} },
    });
    assert.equal(lPing.result.isError, false);
    assert.equal(lPing.result.structuredContent.count, 2);
  } finally {
    await localStdio.close();
  }
});
