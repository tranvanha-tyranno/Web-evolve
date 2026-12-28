import { types } from "../domain/catalog.js";
import {
  visiblePhases,
  setPlan,
  activate,
  maintenance,
  finishTreatment,
} from "../domain/phases.js";
import { blank, recordNote } from "../domain/notes.js";
import { draftKey, sortedNotes, hasContent } from "../domain/drafts.js";
import { ensurePatient } from "../data/migrate.js";
import { validSchedule } from '../domain/schedule.js';

export function routeFor(note) {
  const index = types.indexOf(note.type);
  return [
    index === 0 ? "initial" : index === 4 ? "discharge" : "phase",
    index === 2 ? "assess" : index === 3 ? "end" : "follow",
    note.phase,
  ];
}

// One session owns navigation and changes to a single set of records. No browser APIs.
export function createSession(data, persist) {
  let tab = "overview",
    editOrigin,
    sub = "follow",
    phaseId = null,
    reportId = null,
    stored = true;
  const patient = () => data.patients.find((x) => x.id === data.selected);
  const phases = () => visiblePhases(patient());
  const notes = () => sortedNotes(patient());
  function currentPhase() {
    const list = phases();
    return (
      list.find((x) => x.id === phaseId) ||
      list.find((x) => x.status === "Đang thực hiện") ||
      list[0]
    );
  }
  function currentType() {
    return types[
      tab === "initial"
        ? 0
        : tab === "discharge"
          ? 4
          : sub === "assess"
            ? 2
            : sub === "end"
              ? 3
              : 1
    ];
  }
  function scope() {
    return draftKey(patient().id, currentType(), currentPhase()?.id);
  }
  function prepare() {
    if (
      tab === "initial" ||
      tab === "discharge" ||
      (tab === "phase" && ["follow", "assess", "end"].includes(sub))
    ) {
      data.phaseDrafts[scope()] ??= blank(
        patient(),
        currentType(),
        currentPhase(),
      );
    }
  }
  function save() {
    stored = persist(data) !== false;
    return stored;
  }
  function enter(view, section = "follow", id) {
    if (view === 'edit' && tab !== 'edit') editOrigin = {tab, sub, phaseId, reportId};
    tab = view;
    sub = section;
    reportId = null;
    if (view === "overview") phaseId = null;
    if (id) phaseId = id;
    if (view === "phase") phaseId = currentPhase()?.id;
    if (view === 'documents') return;
    prepare();
    save();
  }
  function selectPatient(id) {
    data.selected = id;
    phaseId = null;
    enter("overview");
  }
  function scopedNotes(type = currentType(), ph = currentPhase()?.id) {
    return notes().filter(
      (n) =>
        n.type === type &&
        ([types[0], types[4]].includes(type) || n.phase === ph),
    );
  }
  function editNote(id, confirmReplace) {
    const n = patient().notes.find((z) => z.id === id);
    if (!n) return;
    const key = draftKey(patient().id, n.type, n.phase),
      old = data.phaseDrafts[key];
    if (old && old.id !== id && hasContent(old) && !confirmReplace()) return;
    if (old?.id !== id) {
      const copy = structuredClone(n);
      if ([types[0], types[4]].includes(n.type)) copy.phase = "";
      data.phaseDrafts[key] = copy;
    }
    enter(...routeFor(n));
  }
  function newNote() {
    data.phaseDrafts[scope()] = blank(patient(), currentType(), currentPhase());
    save();
  }
  function saveNote() {
    const draft = data.phaseDrafts[scope()];
    if (!draft.date || !draft.physio?.trim())
      throw Error("Nhập ngày và physio phụ trách.");
    if (!hasContent(draft)) throw Error("Nhập nội dung ghi chú trước khi lưu.");
    const note = recordNote(patient(), draft);
    newNote();
    return note;
  }
  function savePatient({ code, ...fields }, edit) {
    fields.name = fields.name.trim();
    if (!fields.name) throw Error("Nhập tên hiển thị.");
    if (edit) {
      Object.assign(patient(), fields);
      save();
      return;
    }
    if (
      !/^[a-zA-Z0-9_-]+$/.test(code) ||
      data.patients.some((x) => x.id === code)
    )
      throw Error("Mã hồ sơ phải duy nhất, chỉ gồm chữ, số, - hoặc _.");
    data.patients.push(
      ensurePatient({ ...fields, id: code, phases: [], notes: [] }),
    );
    selectPatient(code);
  }
  function updatePlan(ids) {
    const accepted = setPlan(patient(), data.phaseDrafts, ids);
    prepare();
    save();
    return accepted;
  }
  function updateSchedules(schedules) {
    const owner = patient();
    const entries = schedules.map(({id,...schedule})=>{
      const phase = owner.phases.find(p=>p.id===id);
      if (!phase || !owner.plan.includes(id) || !validSchedule(schedule))
        throw Error('Lịch dự kiến không hợp lệ.');
      return {phase,schedule,previous:phase.schedule};
    });
    if (!entries.some(({schedule,previous})=>['frequency','start','end'].some(k=>(schedule[k] || '') !== (previous?.[k] || '')))) return true;
    for (const {phase,schedule} of entries) phase.schedule = schedule;
    if (save()) return true;
    for (const {phase,previous} of entries) {
      if (previous === undefined) delete phase.schedule;
      else phase.schedule = previous;
    }
    return false;
  }
  function updatePhase({ goal, status }) {
    const ph = currentPhase();
    if (status === "Hoàn thành" && !scopedNotes(types[3]).length)
      throw Error("Lưu End-of-Phase Report trước khi hoàn thành phase.");
    if (status === "Đang thực hiện") activate(patient(), ph);
    Object.assign(ph, { goal, status });
    save();
  }
  function enableMaintenance() {
    enter("phase", "follow", maintenance(patient()).id);
  }
  function finishEpisode() {
    const n = scopedNotes(types[4])[0];
    if (!n) return;
    finishTreatment(patient(), n);
    if (n.disposition === "Chuyển Maintenance / tái khám định kỳ")
      enableMaintenance();
    else save();
  }
  prepare();
  return {
    get data() {
      return data;
    },
    get patient() {
      return patient();
    },
    get tab() {
      return tab;
    },
    get sub() {
      return sub;
    },
    get reportId() {
      return reportId;
    },
    get stored() {
      return stored;
    },
    get draft() {
      return data.phaseDrafts[scope()];
    },
    save,
    selectPatient,
    enter,
    leaveEdit() {
      if (tab !== 'edit') return;
      ({tab, sub, phaseId, reportId} = editOrigin);
      editOrigin = null;
    },
    notes,
    phases,
    currentPhase,
    scopedNotes,
    saveNote,
    newNote,
    editNote,
    savePatient,
    updatePlan,
    updateSchedules,
    updatePhase,
    enableMaintenance,
    finishEpisode,
    showReport(id = null) {
      tab = "report";
      reportId = id;
    },
    change(field, value) {
      data.phaseDrafts[scope()][field] = value;
      save();
    },
    replace(next) {
      data = next;
      selectPatient(next.selected);
    },
  };
}
