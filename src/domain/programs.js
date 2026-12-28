// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
import { uid, date } from "../shared/format.js";
export function duplicateProgram(ph, id) {
  const pr = structuredClone(ph.programs.find((z) => z.id === id));
  pr.id = uid();
  pr.name += " (bản mới)";
  pr.start = date();
  pr.tracking = {};
  pr.ex.forEach((e) => (e.id = uid()));
  ph.programs.push(pr);
  return pr;
}
export function createDay(pr, day) {
  pr.tracking ??= {};
  if (!pr.tracking[day])
    pr.tracking[day] = {
      date: day,
      ex: pr.ex.map((e) => ({ ...e, actual: "", state: "" })),
      note: "",
    };
  return pr.tracking[day];
}
export function updateTrack(phase, prid, day, eid, key, val) {
  const pr = phase.programs.find((z) => z.id === prid),
    d = pr.tracking[day];
  if (eid) {
    const row = d.ex.find((z) => z.id === eid);
    if (row) row[key] = val;
  } else d[key] = val;
}
