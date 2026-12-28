// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
import { types, PHASES, OLD_TYPES } from "../domain/catalog.js";
import { createDay } from "../domain/programs.js";
import { uid } from "../shared/format.js";
export function ensurePatient(x) {
  if (!Array.isArray(x.phases)) x.phases = [];
  if (!x.workflowVersion) {
    const patterns = [
      /kiểm soát|pain management/i,
      /phục hồi chức năng|mobility|stability/i,
      /functional loading|tải chức năng/i,
      /strength|sức mạnh/i,
      /trở lại|return to/i,
    ];
    x.phases.forEach((ph) => {
      const i = patterns.findIndex((r) => r.test(ph.name));
      if (i >= 0 && !x.phases.some((q) => q !== ph && q.key === PHASES[i][0])) {
        ph.key = PHASES[i][0];
        ph.name = PHASES[i][1];
      } else if (/maintenance|duy trì/i.test(ph.name)) {
        ph.key = "maintenance";
        ph.name = "Maintenance / Reassessment";
      } else {
        ph.key = "legacy-" + ph.id;
      }
    });
    x.plan = x.phases
      .filter((ph) => ph.key !== "maintenance")
      .map((ph) => ph.id);
    if (x.id === "EV-DEMO") {
      x.plan = [];
      x.demoFullPlan = true;
    }
    x.workflowVersion = 2;
  }
  PHASES.forEach(([key, name]) => {
    if (!x.phases.some((ph) => ph.key === key))
      x.phases.push({
        id: uid(),
        key,
        name,
        goal: "",
        status: "Dự kiến",
        programs: [],
      });
  });
  if (x.demoFullPlan) {
    x.plan = PHASES.map(([k]) => x.phases.find((ph) => ph.key === k).id);
    x.seedTracking = true;
    delete x.demoFullPlan;
  }
  x.plan ??= [];
  if (!x.plan.length) x.plan = [x.phases.find((ph) => ph.key === "pain").id];
  x.notes ??= [];
  x.notes.forEach((n) => {
    n.type = OLD_TYPES[n.type] || n.type;
    n.objective ??= [];
    n.programIds ??= [];
    n.snapshots ??= [];
    if (n.type === types[0]) n.initialPlan ??= [...x.plan];
  });
  x.phases.forEach((ph) => {
    ph.programs ??= [];
    ph.programs.forEach((pr) => {
      pr.ex ??= [];
      pr.ex.forEach((e) => {
        e.id ??= uid();
      });
      pr.tracking ??= {};
      for (const [day, entry] of Object.entries(pr.tracking)) {
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
          !entry ||
          entry.date !== day ||
          !Array.isArray(entry.ex) ||
          !entry.ex.every(
            (r) => typeof r.id === "string" && /^[a-zA-Z0-9_-]+$/.test(r.id),
          )
        ) {
          throw new Error("Ngày theo dõi không hợp lệ");
        }
      }
    });
  });
  if (x.seedTracking) {
    x.notes
      .filter((n) => n.type === types[1])
      .forEach((n) => {
        let ph = x.phases.find((q) => q.id === n.phase);
        ph?.programs
          .filter((pr) => n.programIds.includes(pr.id))
          .forEach((pr) => createDay(pr, n.date));
      });
    delete x.seedTracking;
  }
  if (
    !x.phases.some((ph) => ph.status === "Đang thực hiện") &&
    !x.phases.some((ph) => ph.status === "Hoàn thành") &&
    x.status === "Đang điều trị"
  ) {
    const ph = x.phases.find((q) => q.id === x.plan[0]);
    if (ph?.status === "Dự kiến") ph.status = "Đang thực hiện";
  }
  return x;
}
