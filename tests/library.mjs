import test from "node:test";
import assert from "node:assert/strict";
import { demoData } from "../src/data/demo.js";
import { reportModel } from "../src/reports/note.js";
import { caseReportModel } from "../src/reports/case.js";
import { normalizeData } from "../src/data/repository.js";
import { createSession } from "../src/application/session.js";
import * as library from "../src/domain/library.js";
import { types } from "../src/domain/catalog.js";

test("Browsing clinic documents does not queue a patient update", () => {
  let writes = 0;
  const app = createSession(normalizeData(demoData()), () => {
    writes++;
  });
  app.enter("documents");
  assert.equal(writes, 0);
});

test("All 825 fields have distinct clinical labels, including exercise repetitions", () => {
  const keys = library.catalog.flatMap((t) => t.rows.map((r, i) => `${t.id}:${i}`));
  const rows = library.appendMeasurements([], new Set(keys));
  assert.equal(rows.length, 825);
  assert.equal(new Set(rows.map((r) => JSON.stringify([r.kind, r.name, r.side, r.unit]))).size, 825);
});

test("Copy prior fields without duplicates, previous results or previous conditions", () => {
  const left = { kind: "ROM", name: "Gập gối", side: "Trái", unit: "°", value: "0", context: "Hôm nay" };
  const right = { ...left, side: "Phải", value: "60", context: "Lần trước" };
  assert.deepEqual(library.copyMeasurements([left], [left, right]), [
    left,
    { ...right, value: "", context: "" },
  ]);
});

test("Migrated custom phases allow all measurement templates", () => {
  assert.equal(library.stageFor("phase", "legacy-old"), "");
  assert.equal(library.stageFor("phase", "pain"), "pain");
});

test("Vietnamese comparison report identifies both visits and preserves entered text", () => {
  const p = normalizeData(demoData()).patients[1];
  const first = p.notes.find((n) => n.type === types[0]),
    last = p.notes.at(-1);
  first.objective[0].context = "Lần đầu";
  last.objective[0].context = "Lần cuối";
  last.feedback = "Follow-up Note";
  const model = reportModel(p, last);
  const text = JSON.stringify(model.blocks);
  assert.ok(text.includes("Lần đầu") && text.includes("Lần cuối"));
  assert.equal(model.title, "Báo cáo kết thúc điều trị");
  assert.ok(model.blocks.some((b) => b.text === last.feedback));
});

test("Measurement conditions appear in the visit and case report, including follow-ups", () => {
  const patient = normalizeData(demoData()).patients[1];
  const n = patient.notes.find((n) => n.phase && n.objective.length);
  n.objective[0].context = "Đo sau khởi động";
  for (const model of [reportModel(patient, n), caseReportModel(patient)]) {
    assert.ok(JSON.stringify(model.blocks).includes("Đo sau khởi động"));
  }
});

test("Reference catalog supports Vietnamese search, sides and duplicate-safe field selection", async () => {
  const { catalog, appendMeasurements, fold, refs } = library;
  assert.equal(catalog.length, 231);
  assert.equal(catalog.flatMap((t) => t.rows).length, 825);
  assert.equal(new Set(catalog.map((t) => t.id)).size, catalog.length);
  assert.ok(catalog.every((t) => refs[t.src][1].startsWith("https://") && t.rows.length));
  assert.equal(fold("Đánh giá GỐI"), "danh gia goi");
  const selected = new Set(["stepdown:0", "stepdown:1"]);
  const rows = appendMeasurements([], selected);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.side).sort(), ["Phải", "Trái"]);
  rows[0].value = "0";
  assert.deepEqual(appendMeasurements([rows[0]], selected), rows);
  assert.equal(rows[1].value, "");
  assert.equal(rows[1].source, "lsd");
});
