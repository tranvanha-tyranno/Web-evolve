// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
import { uid, date } from "../shared/format.js";
import { types } from "./catalog.js";
import { createDay } from "./programs.js";
import { visiblePhases } from "./phases.js";
import { sortedNotes } from "./drafts.js";
import { snapshot, actualVisits } from './schedule.js';
export function blank(patient, type, phase) {
  const ph = [types[0], types[4]].includes(type) ? null : phase;
  return {
    id: uid(),
    type,
    date: date(),
    physio: patient.therapist || "",
    feedback: "",
    pain: null,
    objective: [],
    assessment: "",
    plan: "",
    phase: ph?.id || "",
    programIds: [],
    history: "",
    goals: "",
    intervention: "",
    response: "",
    next: "",
    snapshots: [],
    disposition: "Đã kết thúc điều trị tích cực",
    phaseOutcome: "Chưa kết luận",
  };
}
export function recordNote(patient, draft) {
  const n = structuredClone(draft),
    ph = patient.phases.find((z) => z.id === n.phase);
  n.phaseName = ph?.name || "";
  const prev = patient.notes.find((z) => z.id === n.id);
  if (n.type === types[0]) {
    n.initialPlan = [...(prev?.initialPlan ?? patient.plan)];
    n.initialSchedule = prev ? structuredClone(prev.initialSchedule) :
      visiblePhases(patient).filter(p => patient.plan.includes(p.id)).map(snapshot);
  } else if (ph) n.phaseSchedule = prev ? structuredClone(prev.phaseSchedule) : snapshot(ph);
  n.snapshots = (ph?.programs || [])
    .filter((pr) => n.programIds.includes(pr.id))
    .map(
      (pr) =>
        prev?.snapshots?.find((s) => s.id === pr.id) || {
          id: pr.id,
          name: pr.name,
          start: pr.start,
          notes: pr.notes,
          ex: JSON.parse(JSON.stringify(pr.ex)),
        },
    );
  if (n.type === types[1])
    n.snapshots.forEach((s) => {
      const pr = ph.programs.find((z) => z.id === s.id);
      if (pr) createDay(pr, n.date);
    });
  if (n.type === types[4])
    n.episodeSnapshot = prev ? structuredClone(prev.episodeSnapshot) : visiblePhases(patient)
      .filter((z) => z.key !== "maintenance")
      .map((z) => ({
        name: z.name,
        status: z.status,
        schedule: snapshot(z),
        visits: actualVisits(patient,z,n.date),
        outcome:
          sortedNotes(patient).find(
            (v) => v.phase === z.id && v.type === types[3],
          )?.phaseOutcome || "",
      }));
  const i = patient.notes.findIndex((z) => z.id === n.id);
  if (i >= 0) patient.notes[i] = n;
  else patient.notes.push(n);
  return n;
}
