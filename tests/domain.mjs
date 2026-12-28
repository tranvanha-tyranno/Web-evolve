import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeData, createRepository } from "../src/data/repository.js";
import { createSession } from "../src/application/session.js";
import { types } from "../src/domain/catalog.js";
import { setPlan, activate } from "../src/domain/phases.js";
import { caseReportModel } from "../src/reports/case.js";

const patient = (id) => ({
  id,
  name: id,
  status: "Đang điều trị",
  therapist: "KTV",
  phases: [],
  notes: [],
});
const original = () => ({
  patients: [patient("p1"), patient("p2")],
  selected: "p1",
  drafts: {
    p1: {
      id: "d",
      type: "Đánh giá ban đầu",
      date: "2026-10-21",
      pain: 0,
      physio: "An",
      feedback: "Mẫu",
      objective: [],
      programIds: [],
    },
  },
});
test("Opening a file shows its overview, preserves zero pain and chooses the next action", async () => {
  const app = createSession(normalizeData(original()), () => {});
  assert.equal(app.tab, "overview");
  const { summarize } = await import("../src/domain/overview.js");
  assert.equal(summarize(app).action, "initial");
  app.enter("initial");
  app.saveNote();
  const [one, two] = app.patient.phases;
  app.updatePlan([one.id, two.id]);
  activate(app.patient, two);
  app.enter("phase", "follow", one.id);
  app.enter("overview");
  assert.equal(summarize(app).phase.id, two.id);
  assert.equal(summarize(app).action, "follow");
  assert.equal(summarize(app).pain, 0);
  app.patient.status = "Đã kết thúc";
  assert.equal(summarize(app).action, "report");
  app.enter("all");
  app.selectPatient("p2");
  assert.equal(app.tab, "overview");
  assert.equal(summarize(app).pain, null);
  assert.equal(summarize(app).action, "initial");
});
test("Old drafts keep their owner and numeric zero through a JSON round trip", () => {
  const data = normalizeData(original());
  assert.deepEqual(normalizeData(JSON.parse(JSON.stringify(data))), data);
  const app = createSession(data, () => {});
  app.enter("initial");
  assert.equal(app.draft.pain, 0);
  app.selectPatient("p2");
  app.enter("initial");
  assert.equal(app.draft.pain, null);
  app.selectPatient("p1");
  app.enter("initial");
  assert.equal(app.draft.feedback, "Mẫu");
  app.change("feedback", "");
  app.saveNote();
  assert.equal(app.patient.notes[0].pain, 0);
  assert.equal(app.draft.pain, null);
});
test("An empty draft cannot reinstate a deliberately removed phase on reload", () => {
  const app = createSession(normalizeData(original()), () => {});
  const [one, two] = app.patient.phases;
  app.updatePlan([one.id, two.id]);
  app.enter("phase", "follow", two.id);
  app.updatePlan([one.id]);
  assert.deepEqual(normalizeData(app.data).patients[0].plan, [one.id]);
});
test("Invalid data cannot replace saved records, during startup or import", () => {
  const saved = JSON.stringify(original());
  let raw = saved;
  const repo = createRepository({
    getItem: () => raw,
    setItem: (_, value) => {
      raw = value;
    },
  });
  assert.throws(() => repo.restore({ patients: [patient("a"), patient("a")] }));
  assert.equal(raw, saved);
  raw = "{invalid";
  assert.throws(() => repo.load());
  assert.equal(raw, "{invalid");
});
test("Draft and goal protect distinct phases; maintenance suspends the regular phase", () => {
  const data = normalizeData(original()),
    x = data.patients[0];
  const [one, two, three] = x.phases;
  setPlan(x, data.phaseDrafts, [one.id, two.id, three.id]);
  const app = createSession(data, () => {});
  app.enter("phase", "follow", two.id);
  app.change("feedback", "Tái khám");
  three.goal = "Duy trì";
  setPlan(x, data.phaseDrafts, [one.id]);
  assert.deepEqual(x.plan, [one.id, two.id, three.id]);
  const maintenance = { id: "m", key: "maintenance", programs: [] };
  x.phases.push(maintenance);
  activate(x, maintenance);
  assert.deepEqual(
    x.phases.filter((z) => z.status === "Đang thực hiện"),
    [maintenance],
  );
});
test("Case report is generated from explicit data without a browser, even after a patient switch", () => {
  const app = createSession(normalizeData(original()), () => {});
  app.enter("initial");
  app.saveNote();
  const first = app.patient;
  app.selectPatient("p2");
  const report = caseReportModel(first);
  assert.match(report.filename, /p1/);
  assert(report.blocks.some((b) => b.text === "Mẫu"));
});

for (const [reason, modify] of [
  [
    "orphaned visit",
    (x, p) =>
      p.notes.push({
        ...x.drafts.p1,
        id: "visit",
        type: types[1],
        phase: "missing",
      }),
  ],
  ["invalid therapist", (_, p) => (p.therapist = 123)],
  [
    "draft colliding with a different saved scope",
    (x, p) => {
      p.notes.push({ ...x.drafts.p1 });
      x.drafts.p1.type = types[1];
    },
  ],
  [
    "draft ID reused across phases",
    (x, p) => {
      const phase = p.phases[1].id;
      x.phaseDrafts = {
        [`p1|${types[1]}|${phase}`]: { ...x.drafts.p1, type: types[1], phase },
      };
    },
  ],
])
  test(`Reject ${reason} before replacing the database`, () => {
    const x = original();
    x.patients = normalizeData(x).patients;
    modify(x, x.patients[0]);
    let writes = 0;
    const repo = createRepository({
      setItem() {
        writes++;
      },
    });
    assert.throws(() => repo.restore(x));
    assert.equal(writes, 0);
  });
test("A restored legacy draft in an unplanned phase stays reachable", () => {
  const x = original();
  x.patients = normalizeData(x).patients;
  const phase = x.patients[0].phases[2].id;
  Object.assign(x.drafts.p1, { type: types[1], phase });
  const app = createSession(normalizeData(x), () => {});
  app.enter("phase", "follow", phase);
  assert.equal(app.draft.feedback, "Mẫu");
  assert.equal(app.draft.phase, phase);
  app.saveNote();
  app.editNote("d", () => true);
  app.change("feedback", "Sửa");
  const reloaded = createSession(normalizeData(app.data), () => {});
  reloaded.enter("phase", "follow", phase);
  assert.equal(reloaded.draft.feedback, "Sửa");
});
