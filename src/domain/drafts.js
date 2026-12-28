import { types } from "./catalog.js";
export function draftKey(patientId, type, phase = "") {
  return [
    patientId,
    type,
    [types[0], types[4]].includes(type) ? "" : phase,
  ].join("|");
}
export function sortedNotes(patient) {
  return [...patient.notes]
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
}
export function hasContent(d) {
  return Boolean(
    d.feedback?.trim() ||
    (d.pain !== null && d.pain !== "") ||
    d.objective?.some((o) => o.value?.trim() || o.context?.trim()) ||
    d.assessment?.trim() ||
    d.intervention?.trim() ||
    d.plan?.trim() ||
    d.goals?.trim() ||
    d.history?.trim() ||
    d.response?.trim() ||
    d.next?.trim() ||
    d.programIds?.length,
  );
}
