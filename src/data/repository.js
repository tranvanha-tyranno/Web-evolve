import { ensurePatient } from "./migrate.js";
import { upgradeSample } from './demo.js';
import { validSchedule } from '../domain/schedule.js';
import { OLD_TYPES, types } from "../domain/catalog.js";
import { draftKey, hasContent } from "../domain/drafts.js";

const key = "evolve-demo-v1";
const isId = (v) => typeof v === "string" && /^[a-zA-Z0-9_-]+$/.test(v);
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const uniqueIds = (arr) =>
  Array.isArray(arr) &&
  arr.every((item) => isId(item?.id)) &&
  new Set(arr.map((item) => item.id)).size === arr.length;
function check(condition) {
  if (!condition) throw Error("Cấu trúc hồ sơ không hợp lệ.");
}
function checkNote(n) {
  check(
    isId(n.id) &&
      types.includes(n.type) &&
      typeof n.date === "string" &&
      (!n.phase || isId(n.phase)),
  );
  for (const k of [
    "physio",
    "feedback",
    "assessment",
    "intervention",
    "plan",
    "goals",
    "history",
    "response",
    "next",
  ])
    check(n[k] == null || typeof n[k] === "string");
  check(
    n.pain == null ||
      n.pain === "" ||
      (Number.isInteger(n.pain) && n.pain >= 0 && n.pain <= 10),
  );
  check(
    Array.isArray(n.objective) &&
      n.objective.every((o) =>
        ["name", "unit", "value"].every((k) => typeof o[k] === "string") &&
        ['context','contextHint','testId','source'].every(k=>o[k]==null||typeof o[k]==='string'),
      ),
  );
  check(Array.isArray(n.programIds) && n.programIds.every(isId));
  check(
    !n.snapshots ||
      (Array.isArray(n.snapshots) &&
        n.snapshots.every((s) => Array.isArray(s.ex) && s.ex.every(record))),
  );
  check(!n.initialPlan || Array.isArray(n.initialPlan));
  check(validSchedule(n.phaseSchedule));
  check(n.initialSchedule == null || (Array.isArray(n.initialSchedule) && n.initialSchedule.every(s => isId(s?.id) && validSchedule(s))));
  check(
    !n.episodeSnapshot ||
      (Array.isArray(n.episodeSnapshot) && n.episodeSnapshot.every(item => record(item) && validSchedule(item.schedule))),
  );
}

// Both local startup and file restore go through the same migration, before any write.
export function normalizeData(raw) {
  const {
    patients,
    selected,
    phaseDrafts = {},
    drafts = {},
  } = structuredClone(raw);
  check(
    uniqueIds(patients) &&
      patients.length &&
      record(phaseDrafts) &&
      record(drafts),
  );
  for (const patient of patients) {
    check(
      typeof patient.name === "string" &&
        (patient.condition == null || typeof patient.condition === "string") &&
        (patient.therapist == null || typeof patient.therapist === "string") &&
        uniqueIds(patient.phases) &&
        uniqueIds(patient.notes),
    );
    ensurePatient(patient);
    upgradeSample(patient);
    check(
      Array.isArray(patient.plan) &&
        patient.plan.every((id) => patient.phases.some((z) => z.id === id)),
    );
    for (const phase of patient.phases) {
      check(
        validSchedule(phase.schedule) && uniqueIds(phase.programs) &&
          (phase.goal == null || typeof phase.goal === "string"),
      );
      for (const pr of phase.programs)
        check(uniqueIds(pr.ex) && record(pr.tracking));
    }
    for (const note of patient.notes) {
      checkNote(note);
      if (![types[0], types[4]].includes(note.type))
        check(patient.phases.some((ph) => ph.id === note.phase));
    }
  }
  const normalized = {};
  const draftScopes = new Map();
  function addDraft(pid, n) {
    const owner = patients.find((x) => x.id === pid);
    check(owner && record(n));
    n.type = OLD_TYPES[n.type] || n.type;
    n.objective ??= [];
    n.programIds ??= [];
    if ([types[0], types[4]].includes(n.type)) n.phase = "";
    else {
      n.phase ||=
        owner.phases.find((ph) => ph.status === "Đang thực hiện")?.id ||
        owner.plan[0];
      const ph = owner.phases.find((ph) => ph.id === n.phase);
      check(ph);
      if (hasContent(n) || n.objective.length) {
        if (ph.key === "maintenance") owner.maintenanceEnabled = true;
        else if (!owner.plan.includes(ph.id)) owner.plan.push(ph.id);
      }
    }
    checkNote(n);
    const key = draftKey(pid, n.type, n.phase);
    const id = `${pid}|${n.id}`;
    const saved = owner.notes.find((note) => note.id === n.id);
    check(!saved || draftKey(pid, saved.type, saved.phase) === key);
    check(!draftScopes.has(id) || draftScopes.get(id) === key);
    draftScopes.set(id, key);
    normalized[key] = n;
  }
  for (const [pid, n] of Object.entries(drafts)) addDraft(pid, n);
  for (const [scope, n] of Object.entries(phaseDrafts)) {
    const [pid, type, phase] = scope.split("|");
    check(
      scope === `${pid}|${type}|${phase}` &&
        n.type === type &&
        (n.phase || "") === phase,
    );
    addDraft(pid, n);
  }
  return {
    patients,
    selected: patients.some((p) => p.id === selected)
      ? selected
      : patients[0].id,
    phaseDrafts: normalized,
    drafts: {},
  };
}
export function createRepository(storage) {
  function save(data) {
    storage.setItem(key, JSON.stringify(data));
  }
  return {
    load() {
      const raw = storage.getItem(key);
      return raw === null ? null : normalizeData(JSON.parse(raw));
    },
    save,
    restore(raw) {
      const data = normalizeData(raw);
      save(data);
      return data;
    },
    readTheme() {
      return storage.getItem("evolve-theme") || "system";
    },
    writeTheme(value) {
      storage.setItem("evolve-theme", value);
    },
  };
}
