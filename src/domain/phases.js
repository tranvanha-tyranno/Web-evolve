// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
import { phaseOf, types } from "./catalog.js";
import { draftKey, hasContent } from "./drafts.js";
import { uid } from "../shared/format.js";
export function visiblePhases(x) {
  return x.phases
    .filter(
      (ph) =>
        x.plan.includes(ph.id) ||
        (ph.key === "maintenance" && x.maintenanceEnabled) ||
        ph.status === "Hoàn thành" ||
        ph.status === "Đang thực hiện" ||
        x.notes.some((n) => n.phase === ph.id && n.type !== types[0]) ||
        ph.programs.length,
    )
    .sort(
      (a, b) =>
        (phaseOf(a) < 0 ? 99 : phaseOf(a)) - (phaseOf(b) < 0 ? 99 : phaseOf(b)),
    );
}
function protectedPhase(patient, drafts, ph) {
  return (
    ph.status === "Hoàn thành" ||
    ph.goal?.trim() ||
    types.slice(1, 4).some((type) => {
      const note = drafts[draftKey(patient.id, type, ph.id)];
      return (
        note &&
        (hasContent(note) ||
          note.objective?.length ||
          (note.phaseOutcome && note.phaseOutcome !== "Chưa kết luận"))
      );
    }) ||
    ph.programs.length ||
    patient.notes.some((n) => n.phase === ph.id && n.type !== types[0])
  );
}

export function activate(patient, phase) {
  for (const other of patient.phases) {
    if (other.status === "Đang thực hiện") other.status = "Tạm ngưng";
  }
  phase.status = "Đang thực hiện";
}
export function setPlan(patient, drafts, requested) {
  const kept = patient.phases.filter(
    (ph) =>
      requested.includes(ph.id) ||
      (patient.plan.includes(ph.id) && protectedPhase(patient, drafts, ph)),
  );
  if (!kept.length) return false;
  kept.sort((a, b) => phaseOf(a) - phaseOf(b));
  patient.plan = kept.map((ph) => ph.id);
  for (const ph of patient.phases)
    if (
      ph.key !== "maintenance" &&
      !patient.plan.includes(ph.id) &&
      ph.status === "Đang thực hiện"
    )
      ph.status = "Dự kiến";
  return requested.length === kept.length;
}
export function maintenance(x) {
  if (!x.phases.some((ph) => ph.key === "maintenance"))
    x.phases.push({
      id: uid(),
      key: "maintenance",
      name: "Maintenance / Reassessment",
      goal: "",
      status: "Dự kiến",
      programs: [],
    });
  x.maintenanceEnabled = true;
  return x.phases.find((ph) => ph.key === "maintenance");
}
export function finishTreatment(patient, n) {
  patient.status = n.disposition === "Tạm ngưng" ? "Tạm ngưng" : "Đã kết thúc";
  patient.phases
    .filter((ph) => ph.status === "Đang thực hiện" && ph.key !== "maintenance")
    .forEach((ph) => (ph.status = "Tạm ngưng"));
}
