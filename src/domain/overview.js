import { types } from "./catalog.js";
import { draftKey } from "./drafts.js";

export function summarize(app) {
  const { patient } = app;
  const notes = app.notes();
  const scores = notes.filter((n) => Number.isInteger(n.pain)).reverse();
  const phases = app.phases();
  const plan = phases.filter((ph) => patient.plan.includes(ph.id));
  const phase = phases.find((ph) => ph.status === "Đang thực hiện");
  const closed = patient.status === "Đã kết thúc";
  const final = closed && notes.find((n) => n.type === types[4]);
  const action = closed
    ? "report"
    : patient.status === "Tạm ngưng"
      ? "review"
      : !notes.length
        ? "initial"
        : phase
          ? "follow"
          : "review";
  const followDraft =
    phase && app.data.phaseDrafts[draftKey(patient.id, types[1], phase.id)];
  return {
    editingVisit:
      action === "follow" &&
      !!followDraft &&
      notes.some((n) => n.id === followDraft.id),
    notes,
    phase,
    plan,
    scores,
    final,
    closed,
    action,
    pain: scores.at(-1)?.pain ?? null,
    completed: plan.filter((ph) => ph.status === "Hoàn thành").length,
    visits: notes.filter((n) => n.type === types[1]).length,
    goal: closed
      ? final?.goals || final?.assessment
      : phase?.goal ||
        patient.goals ||
        notes.find((n) => n.type === types[0])?.goals,
  };
}
