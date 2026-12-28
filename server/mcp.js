import {
  types,
  PHASES,
  phaseName,
  phaseOf,
  isSamplePatient,
} from "../src/domain/catalog.js";
import { ensurePatient } from "../src/data/migrate.js";
import { blank, recordNote } from "../src/domain/notes.js";
import {
  visiblePhases,
  setPlan,
  activate,
  maintenance,
} from "../src/domain/phases.js";
import { draftKey, sortedNotes } from "../src/domain/drafts.js";
import { createDay, updateTrack } from "../src/domain/programs.js";
import { validSchedule, visits, actualVisits } from "../src/domain/schedule.js";
import { measurements } from "../src/domain/results.js";
import { uid, date as todayDate } from "../src/shared/format.js";

const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const DEFAULT_PROTOCOL = "2025-03-26";

const NOTE_TYPE_ALIASES = {
  initial: types[0],
  follow: types[1],
  followup: types[1],
  "follow-up": types[1],
  assess: types[2],
  assessment: types[2],
  end: types[3],
  "end-of-phase": types[3],
  discharge: types[4],
  completion: types[4],
};

const MEASUREMENT_KINDS = [
  { kind: "ROM", defaultUnit: "độ", description: "Tầm vận động khớp (Range of Motion)" },
  { kind: "MMT", defaultUnit: "/5", description: "Sức cơ bằng tay (Manual Muscle Testing)" },
  { kind: "Special test", defaultUnit: "", description: "Nghiệm pháp lâm sàng đặc hiệu" },
  { kind: "Pain", defaultUnit: "/10", description: "Mức độ đau bổ sung" },
  { kind: "Functional test", defaultUnit: "", description: "Kiểm tra chức năng (PSFS, hop, balance...)" },
  { kind: "Khác", defaultUnit: "", description: "Chỉ số đo khác" },
];

const DEFAULT_UNITS = new Map([
  ["ROM", "độ"],
  ["MMT", "/5"],
  ["Pain", "/10"],
]);

const SIDES = ["—", "Trái", "Phải", "Hai bên"];
const PATIENT_STATUSES = ["Đang điều trị", "Tạm ngưng", "Đã kết thúc"];
const PHASE_STATUSES = ["Dự kiến", "Đang thực hiện", "Hoàn thành", "Tạm ngưng"];
const PHASE_OUTCOMES = [
  "Chưa kết luận",
  "Đạt mục tiêu",
  "Đạt một phần",
  "Chưa đạt",
  "Kết thúc sớm / chuyển hướng",
];
const DISPOSITIONS = [
  "Đã kết thúc điều trị tích cực",
  "Chuyển Maintenance / tái khám định kỳ",
  "Tạm ngưng",
  "Chuyển hướng / cơ sở khác",
];
const TRACKING_STATES = ["", "Hoàn thành", "Điều chỉnh", "Không thực hiện"];

const INSTRUCTIONS =
  "Evolve Clinical Notes MCP Server: fast clinical data entry for physiotherapy. Prefer quick_intake to create a new patient + rehab plan + initial SOAP note + exercise program in one call; prefer quick_followup to record routine visits + pain/ROM/MMT + exercise tracking in one call (supports fuzzy Vietnamese patientQuery). Use batch_import_notes for bulk historical imports. Set saveAsDraft: true when the clinician wants to review on the web UI before finalizing. Call get_clinical_catalog if unsure of phase keys, note types, or measurement units.";

function toolError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function folded(s) {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d")
    .trim();
}

function resolveNoteType(raw) {
  const key = String(raw ?? "").trim();
  if (!key) throw toolError(400, "Thiếu loại ghi chú (type).");
  if (types.includes(key)) return key;
  const mapped = NOTE_TYPE_ALIASES[key.toLowerCase()];
  if (mapped) return mapped;
  throw toolError(
    400,
    `Loại ghi chú không hợp lệ: "${key}". Hợp lệ: initial, follow, assess, end, discharge (hoặc tên đầy đủ).`,
  );
}

function findPatientOrThrow(data, patientId) {
  const id = String(patientId ?? "").trim();
  if (!id) throw toolError(400, "Thiếu patientId.");
  const patient = data.patients.find((p) => p.id === id);
  if (!patient) throw toolError(404, `Không tìm thấy hồ sơ bệnh nhân "${id}".`);
  return patient;
}

function resolvePatientByIdOrQuery(data, { patientId, patientQuery }) {
  if (patientId && String(patientId).trim()) {
    return findPatientOrThrow(data, patientId);
  }
  const q = folded(patientQuery);
  if (!q) throw toolError(400, "Cần cung cấp patientId hoặc patientQuery.");
  const matches = data.patients.filter((p) =>
    folded(`${p.name} ${p.id}`).includes(q),
  );
  if (matches.length === 0) {
    throw toolError(404, `Không tìm thấy bệnh nhân khớp với "${patientQuery}".`);
  }
  if (matches.length > 1) {
    const candidates = matches.map((p) => `${p.name} (${p.id})`).join(", ");
    throw toolError(
      400,
      `Tìm thấy nhiều hồ sơ khớp với "${patientQuery}": ${candidates}. Hãy chỉ rõ patientId.`,
    );
  }
  return matches[0];
}

function generateUniquePatientCode(patients) {
  const base = `EV-${Date.now().toString().slice(-5)}`;
  if (!patients.some((p) => p.id === base)) return base;
  let i = 1;
  while (patients.some((p) => p.id === `${base}-${i}`)) i += 1;
  return `${base}-${i}`;
}

function objectiveIdentity(o) {
  return JSON.stringify([
    String(o.kind ?? "").trim().toLowerCase(),
    String(o.name ?? "").trim().toLowerCase(),
    String(o.side ?? "—").trim(),
    String(o.unit ?? "").trim().toLowerCase(),
  ]);
}

function buildMetricsDelta(notes, phaseId) {
  return measurements(notes || [], phaseId).map((m) => ({
    key: m.key,
    label: m.label,
    unit: m.unit,
    latest: m.points.at(-1)?.value ?? null,
    previous: m.points.length > 1 ? m.points.at(-2).value : null,
    first: m.points[0]?.value ?? null,
    delta: m.delta,
    count: m.points.length,
  }));
}

function applyNoteFields(draft, args, patient) {
  if (args.date !== undefined) draft.date = String(args.date).trim();
  if (args.physio !== undefined) draft.physio = String(args.physio).trim();
  if (!draft.physio) draft.physio = patient.therapist || "Physiotherapist";
  if (args.pain !== undefined) {
    if (args.pain === null) draft.pain = null;
    else if (Number.isInteger(args.pain) && args.pain >= 0 && args.pain <= 10) {
      draft.pain = args.pain;
    } else {
      throw toolError(400, "Điểm đau (pain) phải là số nguyên 0..10 hoặc null.");
    }
  }
  for (const field of [
    "feedback",
    "history",
    "assessment",
    "goals",
    "intervention",
    "response",
    "plan",
    "next",
  ]) {
    if (args[field] !== undefined) draft[field] = String(args[field]);
  }
  if (args.objective !== undefined) {
    draft.objective = normalizeObjectiveList(args.objective);
  }
  if (args.programIds !== undefined) {
    draft.programIds = Array.isArray(args.programIds)
      ? args.programIds.map(String)
      : [];
  }
  if (args.phaseOutcome !== undefined) {
    if (!PHASE_OUTCOMES.includes(args.phaseOutcome)) {
      throw toolError(400, "phaseOutcome không hợp lệ.");
    }
    draft.phaseOutcome = args.phaseOutcome;
  }
  if (args.disposition !== undefined) {
    if (!DISPOSITIONS.includes(args.disposition)) {
      throw toolError(400, "disposition không hợp lệ.");
    }
    draft.disposition = args.disposition;
  }
}

function upsertProgram(ph, programArgs) {
  const progName = String(programArgs.name ?? "").trim();
  if (!progName) throw toolError(400, "Tên chương trình không được để trống.");
  const exercises = (programArgs.exercises || []).map((ex) => {
    const exName = String(ex?.name ?? "").trim();
    if (!exName) throw toolError(400, "Mỗi bài tập cần có tên.");
    return {
      id: ex.id && /^[a-zA-Z0-9_-]+$/.test(ex.id) ? ex.id : uid(),
      name: exName,
      set: String(ex.set ?? ""),
      rep: String(ex.rep ?? ""),
      load: String(ex.load ?? ""),
      freq: String(ex.freq ?? ""),
      note: String(ex.note ?? ""),
    };
  });
  const idx = programArgs.programId
    ? ph.programs.findIndex((pr) => pr.id === programArgs.programId)
    : -1;
  let program;
  if (idx >= 0) {
    const prev = ph.programs[idx];
    program = {
      id: prev.id,
      name: progName,
      start: programArgs.start
        ? String(programArgs.start).trim()
        : prev.start || todayDate(),
      notes:
        programArgs.notes !== undefined
          ? String(programArgs.notes)
          : prev.notes || "",
      ex: exercises,
      tracking: prev.tracking || {},
    };
    ph.programs[idx] = program;
  } else {
    program = {
      id:
        programArgs.programId && /^[a-zA-Z0-9_-]+$/.test(programArgs.programId)
          ? programArgs.programId
          : uid(),
      name: progName,
      start: programArgs.start ? String(programArgs.start).trim() : todayDate(),
      notes: String(programArgs.notes ?? ""),
      ex: exercises,
      tracking: {},
    };
    ph.programs.push(program);
  }
  return program;
}

function findPhaseOrThrow(patient, { phaseId, phaseKey }, allowActiveFallback = false) {
  if (phaseId) {
    const ph = patient.phases.find((p) => p.id === phaseId);
    if (!ph) throw toolError(404, `Không tìm thấy phaseId "${phaseId}".`);
    return ph;
  }
  if (phaseKey) {
    const key = String(phaseKey).trim();
    const ph = patient.phases.find((p) => p.key === key);
    if (!ph) {
      throw toolError(
        404,
        `Không tìm thấy phaseKey "${key}". Hợp lệ: ${PHASES.map(([k]) => k).join(", ")}, maintenance.`,
      );
    }
    return ph;
  }
  if (allowActiveFallback) {
    const active =
      patient.phases.find((p) => p.status === "Đang thực hiện") ||
      patient.phases.find((p) => patient.plan.includes(p.id)) ||
      patient.phases[0];
    if (active) return active;
  }
  throw toolError(400, "Cần cung cấp phaseKey hoặc phaseId.");
}

function formatPhaseSummary(patient, ph) {
  const planned = visits(ph.schedule);
  return {
    id: ph.id,
    key: ph.key,
    name: ph.name,
    nameVi: phaseName(ph.name),
    status: ph.status,
    goal: ph.goal || "",
    inPlan: patient.plan.includes(ph.id),
    schedule: ph.schedule || null,
    plannedVisits: planned,
    actualVisits: actualVisits(patient, ph),
    programCount: ph.programs?.length || 0,
  };
}

function buildCatalog() {
  return {
    phases: [
      ...PHASES.map(([key, name], index) => ({
        order: index + 1,
        key,
        name,
        nameVi: phaseName(name),
      })),
      {
        order: 6,
        key: "maintenance",
        name: "Maintenance / Reassessment",
        nameVi: phaseName("Maintenance / Reassessment"),
        optional: true,
      },
    ],
    noteTypes: [
      { alias: "initial", type: types[0], labelVi: "Phiếu khám ban đầu", requiresPhase: false },
      { alias: "follow", type: types[1], labelVi: "Ghi chú tái khám", requiresPhase: true },
      { alias: "assess", type: types[2], labelVi: "Đánh giá giai đoạn", requiresPhase: true },
      { alias: "end", type: types[3], labelVi: "Báo cáo cuối giai đoạn", requiresPhase: true },
      { alias: "discharge", type: types[4], labelVi: "Báo cáo kết thúc điều trị", requiresPhase: false },
    ],
    measurementKinds: MEASUREMENT_KINDS,
    sides: SIDES,
    patientStatuses: PATIENT_STATUSES,
    phaseStatuses: PHASE_STATUSES,
    phaseOutcomes: PHASE_OUTCOMES,
    dispositions: DISPOSITIONS,
    trackingStates: TRACKING_STATES,
    painScale: { min: 0, max: 10, unit: "/10" },
  };
}

function summarizePatientList(patients, { search = "", includeSamples = true } = {}) {
  const q = folded(search);
  return patients
    .filter((p) => (includeSamples ? true : !isSamplePatient(p)))
    .filter((p) =>
      q ? folded(`${p.name} ${p.id} ${p.condition || ""} ${p.therapist || ""}`).includes(q) : true,
    )
    .map((p) => {
      const notes = sortedNotes(p);
      const activePhase = p.phases.find((ph) => ph.status === "Đang thực hiện");
      const latestPainNote = notes.find((n) => Number.isInteger(n.pain));
      return {
        id: p.id,
        name: p.name,
        condition: p.condition || "",
        therapist: p.therapist || "",
        status: p.status,
        start: p.start || "",
        isSample: isSamplePatient(p),
        noteCount: p.notes?.length || 0,
        activePhase: activePhase
          ? { id: activePhase.id, key: activePhase.key, nameVi: phaseName(activePhase.name) }
          : null,
        latestPain: latestPainNote ? latestPainNote.pain : null,
      };
    });
}

function normalizeObjectiveList(items) {
  if (!Array.isArray(items)) return [];
  return items.map((o) => {
    const kind = String(o?.kind ?? "Khác").trim() || "Khác";
    const name = String(o?.name ?? "").trim();
    const side = SIDES.includes(o?.side) ? o.side : "—";
    const value = o?.value == null ? "" : String(o.value).trim();
    const unit =
      o?.unit !== undefined && o?.unit !== null
        ? String(o.unit).trim()
        : DEFAULT_UNITS.get(kind) || "";
    return { kind, name, side, value, unit };
  });
}

function normalizeScheduleInput(schedule) {
  if (schedule == null) return undefined;
  if (typeof schedule !== "object" || Array.isArray(schedule)) {
    throw toolError(400, "Lịch dự kiến (schedule) phải là object.");
  }
  const normalized = {
    frequency:
      schedule.frequency === "" || schedule.frequency == null
        ? ""
        : Number(schedule.frequency),
    start: schedule.start == null ? "" : String(schedule.start).trim(),
    end: schedule.end == null ? "" : String(schedule.end).trim(),
  };
  if (!validSchedule(normalized)) {
    throw toolError(
      400,
      "Lịch dự kiến không hợp lệ (frequency 1..21, ngày YYYY-MM-DD, end >= start).",
    );
  }
  return normalized;
}

const TOOL_DEFINITIONS = [
  {
    name: "get_clinical_catalog",
    description:
      "Lấy danh mục chuẩn: các giai đoạn (phaseKeys), loại ghi chú (noteTypes), loại chỉ số đo (ROM/MMT/Pain/Special test/Functional test), đơn vị mặc định, trạng thái và kết quả.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "list_patients",
    description: "Liệt kê danh sách hồ sơ bệnh nhân (có thể lọc theo từ khóa hoặc ẩn hồ sơ mẫu).",
    inputSchema: {
      type: "object",
      properties: {
        search: { type: "string", description: "Từ khóa tìm theo tên, mã, tình trạng hoặc KTV." },
        includeSamples: { type: "boolean", description: "Bao gồm hồ sơ mẫu EV-DEMO* (mặc định true)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_patient",
    description:
      "Xem chi tiết hồ sơ bệnh nhân: thông tin hành chính, lộ trình các giai đoạn kèm lịch dự kiến, chương trình bài tập, xu hướng chỉ số và tóm tắt ghi chú.",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string", description: "Mã hồ sơ bệnh nhân." },
      },
      required: ["patientId"],
      additionalProperties: false,
    },
  },
  {
    name: "create_patient",
    description: "Tạo hồ sơ bệnh nhân mới kèm lộ trình giai đoạn tùy chọn.",
    inputSchema: {
      type: "object",
      properties: {
        code: { type: "string", description: "Mã hồ sơ duy nhất (chữ, số, - hoặc _). Ví dụ: BN-002." },
        name: { type: "string", description: "Tên hiển thị của bệnh nhân." },
        condition: { type: "string", description: "Tình trạng / chẩn đoán." },
        therapist: { type: "string", description: "Kỹ thuật viên phụ trách." },
        start: { type: "string", description: "Ngày bắt đầu YYYY-MM-DD (mặc định hôm nay)." },
        status: { type: "string", enum: PATIENT_STATUSES },
        goals: { type: "string", description: "Mục tiêu chức năng." },
        phaseKeys: {
          type: "array",
          items: { type: "string" },
          description: "Danh sách phaseKey muốn bật ban đầu (ví dụ: ['pain','mobility','strength']).",
        },
      },
      required: ["code", "name"],
      additionalProperties: false,
    },
  },
  {
    name: "update_patient",
    description: "Cập nhật thông tin hồ sơ bệnh nhân.",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
        name: { type: "string" },
        condition: { type: "string" },
        therapist: { type: "string" },
        start: { type: "string", description: "YYYY-MM-DD" },
        status: { type: "string", enum: PATIENT_STATUSES },
        goals: { type: "string" },
      },
      required: ["patientId"],
      additionalProperties: false,
    },
  },
  {
    name: "delete_patient",
    description: "Xóa vĩnh viễn một hồ sơ bệnh nhân (chỉ dành cho mã quyền admin).",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
      },
      required: ["patientId"],
      additionalProperties: false,
    },
  },
  {
    name: "update_rehab_plan",
    description:
      "Điều chỉnh lộ trình phục hồi: chọn các giai đoạn (phaseKeys hoặc phaseCount), bật giai đoạn duy trì (maintenance), và thiết lập lịch dự kiến (tần suất buổi/tuần, từ ngày, đến ngày).",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
        phaseKeys: { type: "array", items: { type: "string" } },
        phaseCount: { type: "integer", minimum: 1, maximum: 5 },
        enableMaintenance: { type: "boolean" },
        schedules: {
          type: "array",
          items: {
            type: "object",
            properties: {
              phaseKey: { type: "string" },
              phaseId: { type: "string" },
              frequency: { type: ["integer", "string"], description: "Số buổi/tuần (1..21) hoặc chuỗi rỗng." },
              start: { type: "string", description: "YYYY-MM-DD" },
              end: { type: "string", description: "YYYY-MM-DD" },
            },
            additionalProperties: false,
          },
        },
      },
      required: ["patientId"],
      additionalProperties: false,
    },
  },
  {
    name: "update_phase",
    description: "Cập nhật mục tiêu, trạng thái hoặc lịch dự kiến của một giai đoạn điều trị.",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
        phaseKey: { type: "string" },
        phaseId: { type: "string" },
        goal: { type: "string" },
        status: { type: "string", enum: PHASE_STATUSES },
        schedule: {
          type: "object",
          properties: {
            frequency: { type: ["integer", "string"] },
            start: { type: "string" },
            end: { type: "string" },
          },
          additionalProperties: false,
        },
      },
      required: ["patientId"],
      additionalProperties: false,
    },
  },
  {
    name: "list_notes",
    description: "Lấy toàn bộ ghi chú lâm sàng của bệnh nhân (có thể lọc theo giai đoạn hoặc loại ghi chú).",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
        phaseKey: { type: "string" },
        phaseId: { type: "string" },
        type: { type: "string", description: "initial | follow | assess | end | discharge hoặc tên đầy đủ." },
      },
      required: ["patientId"],
      additionalProperties: false,
    },
  },
  {
    name: "create_or_update_note",
    description:
      "Tạo mới hoặc cập nhật phiếu ghi chú SOAP (bao gồm điểm đau NPRS 0-10, các chỉ số ROM/MMT/Special test/Functional test, nhận định, can thiệp, kế hoạch). Có thể lưu trực tiếp hoặc lưu thành bản nháp (saveAsDraft: true) để chuyên viên xem lại trên giao diện.",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
        noteId: { type: "string", description: "Truyền vào nếu muốn cập nhật một phiếu đã lưu." },
        type: {
          type: "string",
          description: "initial | follow | assess | end | discharge (hoặc tên đầy đủ trong catalog).",
        },
        phaseKey: { type: "string", description: "Bắt buộc cho follow/assess/end nếu không truyền phaseId." },
        phaseId: { type: "string" },
        date: { type: "string", description: "YYYY-MM-DD (mặc định hôm nay)." },
        physio: { type: "string" },
        pain: { type: ["integer", "null"], minimum: 0, maximum: 10 },
        feedback: { type: "string" },
        history: { type: "string" },
        objective: {
          type: "array",
          items: {
            type: "object",
            properties: {
              kind: { type: "string" },
              name: { type: "string" },
              side: { type: "string", enum: SIDES },
              value: { type: ["string", "number"] },
              unit: { type: "string" },
            },
            required: ["kind", "name", "value"],
            additionalProperties: false,
          },
        },
        assessment: { type: "string" },
        goals: { type: "string" },
        intervention: { type: "string" },
        response: { type: "string" },
        plan: { type: "string" },
        next: { type: "string" },
        programIds: { type: "array", items: { type: "string" } },
        phaseOutcome: { type: "string", enum: PHASE_OUTCOMES },
        disposition: { type: "string", enum: DISPOSITIONS },
        saveAsDraft: { type: "boolean", description: "true để lưu nháp, false/bỏ trống để lưu chính thức." },
      },
      required: ["patientId", "type"],
      additionalProperties: false,
    },
  },
  {
    name: "get_metrics_summary",
    description:
      "Tổng hợp chuỗi diễn tiến NPRS và các chỉ số khách quan (ROM, MMT, Special test, Functional test) kèm độ thay đổi (delta).",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
        phaseKey: { type: "string" },
        phaseId: { type: "string" },
      },
      required: ["patientId"],
      additionalProperties: false,
    },
  },
  {
    name: "create_or_update_program",
    description: "Tạo mới hoặc chỉnh sửa chương trình bài tập trong một giai đoạn điều trị.",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
        phaseKey: { type: "string" },
        phaseId: { type: "string" },
        programId: { type: "string", description: "Truyền vào nếu muốn cập nhật chương trình hiện có." },
        name: { type: "string", description: "Tên chương trình bài tập." },
        start: { type: "string", description: "YYYY-MM-DD" },
        notes: { type: "string" },
        exercises: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              name: { type: "string" },
              set: { type: "string" },
              rep: { type: "string" },
              load: { type: "string" },
              freq: { type: "string" },
              note: { type: "string" },
            },
            required: ["name"],
            additionalProperties: false,
          },
        },
      },
      required: ["patientId", "name", "exercises"],
      additionalProperties: false,
    },
  },
  {
    name: "record_exercise_tracking",
    description: "Ghi nhận nhật ký tập luyện hằng ngày cho một chương trình bài tập.",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
        phaseKey: { type: "string" },
        phaseId: { type: "string" },
        programId: { type: "string" },
        date: { type: "string", description: "Ngày tập YYYY-MM-DD." },
        note: { type: "string", description: "Ghi chú chung cho ngày tập." },
        entries: {
          type: "array",
          items: {
            type: "object",
            properties: {
              exerciseId: { type: "string" },
              exerciseName: { type: "string" },
              actual: { type: "string", description: "Thực tế thực hiện, ví dụ: 3×10 / 5 kg." },
              state: { type: "string", enum: TRACKING_STATES },
            },
            additionalProperties: false,
          },
        },
      },
      required: ["patientId", "programId", "date"],
      additionalProperties: false,
    },
  },
  {
    name: "quick_intake",
    description:
      "NHẬP NHANH CA MỚI (1 lệnh duy nhất): tạo hồ sơ bệnh nhân (tự sinh mã nếu bỏ trống), bật lộ trình & lịch dự kiến, tạo chương trình bài tập ban đầu và lưu phiếu khám ban đầu (SOAP + NPRS + ROM/MMT/test).",
    inputSchema: {
      type: "object",
      properties: {
        code: { type: "string", description: "Mã hồ sơ tùy chọn (bỏ trống sẽ tự sinh EV-xxxxx)." },
        name: { type: "string", description: "Tên bệnh nhân." },
        condition: { type: "string", description: "Tình trạng / chẩn đoán." },
        therapist: { type: "string", description: "Kỹ thuật viên phụ trách." },
        start: { type: "string", description: "Ngày bắt đầu YYYY-MM-DD." },
        status: { type: "string", enum: PATIENT_STATUSES },
        goals: { type: "string", description: "Mục tiêu chức năng." },
        phaseKeys: { type: "array", items: { type: "string" } },
        phaseCount: { type: "integer", minimum: 1, maximum: 5 },
        schedules: {
          type: "array",
          items: {
            type: "object",
            properties: {
              phaseKey: { type: "string" },
              frequency: { type: ["integer", "string"] },
              start: { type: "string" },
              end: { type: "string" },
            },
            additionalProperties: false,
          },
        },
        initialNote: {
          type: "object",
          properties: {
            date: { type: "string" },
            physio: { type: "string" },
            pain: { type: ["integer", "null"], minimum: 0, maximum: 10 },
            feedback: { type: "string" },
            history: { type: "string" },
            objective: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  kind: { type: "string" },
                  name: { type: "string" },
                  side: { type: "string", enum: SIDES },
                  value: { type: ["string", "number"] },
                  unit: { type: "string" },
                },
                required: ["kind", "name", "value"],
                additionalProperties: false,
              },
            },
            assessment: { type: "string" },
            goals: { type: "string" },
            intervention: { type: "string" },
            response: { type: "string" },
            plan: { type: "string" },
            next: { type: "string" },
            saveAsDraft: { type: "boolean" },
          },
          additionalProperties: false,
        },
        program: {
          type: "object",
          properties: {
            phaseKey: { type: "string" },
            name: { type: "string" },
            start: { type: "string" },
            notes: { type: "string" },
            exercises: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  set: { type: "string" },
                  rep: { type: "string" },
                  load: { type: "string" },
                  freq: { type: "string" },
                  note: { type: "string" },
                },
                required: ["name"],
                additionalProperties: false,
              },
            },
          },
          required: ["name", "exercises"],
          additionalProperties: false,
        },
        selectPatient: { type: "boolean", description: "Mặc định true: chọn hồ sơ mới làm hồ sơ đang mở trên web." },
      },
      required: ["name"],
      additionalProperties: false,
    },
  },
  {
    name: "quick_followup",
    description:
      "NHẬP NHANH BUỔI TÁI KHÁM (1 lệnh duy nhất): tìm bệnh nhân theo tên không dấu (patientQuery) hoặc patientId, tự chọn giai đoạn đang thực hiện, ghi phiếu tái khám (SOAP + NPRS + chỉ số đo), cập nhật nhật ký bài tập và trả về độ thay đổi (metricsDelta).",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
        patientQuery: { type: "string", description: "Tên hoặc mã gần đúng (không phân biệt dấu tiếng Việt)." },
        phaseKey: { type: "string" },
        phaseId: { type: "string" },
        date: { type: "string", description: "YYYY-MM-DD (mặc định hôm nay)." },
        physio: { type: "string" },
        pain: { type: ["integer", "null"], minimum: 0, maximum: 10 },
        feedback: { type: "string" },
        objective: {
          type: "array",
          items: {
            type: "object",
            properties: {
              kind: { type: "string" },
              name: { type: "string" },
              side: { type: "string", enum: SIDES },
              value: { type: ["string", "number"] },
              unit: { type: "string" },
            },
            required: ["kind", "name", "value"],
            additionalProperties: false,
          },
        },
        copyPreviousMeasurements: {
          type: "boolean",
          description: "Khi lưu nháp (saveAsDraft: true), tự chép các dòng chỉ số của buổi trước chưa có trong objective để KTV điền nốt.",
        },
        assessment: { type: "string" },
        intervention: { type: "string" },
        response: { type: "string" },
        plan: { type: "string" },
        next: { type: "string" },
        programIds: { type: "array", items: { type: "string" } },
        tracking: {
          type: "array",
          items: {
            type: "object",
            properties: {
              programId: { type: "string" },
              programName: { type: "string" },
              note: { type: "string" },
              entries: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    exerciseId: { type: "string" },
                    exerciseName: { type: "string" },
                    actual: { type: "string" },
                    state: { type: "string", enum: TRACKING_STATES },
                  },
                  additionalProperties: false,
                },
              },
            },
            additionalProperties: false,
          },
        },
        saveAsDraft: { type: "boolean" },
        selectPatient: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "batch_import_notes",
    description:
      "Nhập hàng loạt nhiều ghi chú lâm sàng cũ cho một bệnh nhân trong 1 giao dịch nguyên tử (tự sắp xếp theo ngày tăng dần).",
    inputSchema: {
      type: "object",
      properties: {
        patientId: { type: "string" },
        notes: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            properties: {
              type: { type: "string" },
              phaseKey: { type: "string" },
              phaseId: { type: "string" },
              date: { type: "string" },
              physio: { type: "string" },
              pain: { type: ["integer", "null"], minimum: 0, maximum: 10 },
              feedback: { type: "string" },
              history: { type: "string" },
              objective: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    kind: { type: "string" },
                    name: { type: "string" },
                    side: { type: "string", enum: SIDES },
                    value: { type: ["string", "number"] },
                    unit: { type: "string" },
                  },
                  required: ["kind", "name", "value"],
                  additionalProperties: false,
                },
              },
              assessment: { type: "string" },
              goals: { type: "string" },
              intervention: { type: "string" },
              response: { type: "string" },
              plan: { type: "string" },
              next: { type: "string" },
              programIds: { type: "array", items: { type: "string" } },
              phaseOutcome: { type: "string", enum: PHASE_OUTCOMES },
              disposition: { type: "string", enum: DISPOSITIONS },
            },
            required: ["type", "date"],
            additionalProperties: false,
          },
        },
      },
      required: ["patientId", "notes"],
      additionalProperties: false,
    },
  },
];

const PROMPT_DEFINITIONS = [
  {
    name: "quick_intake_from_text",
    description:
      "Phân tích ghi chú khám ban đầu viết tắt / giọng nói tiếng Việt và gọi quick_intake để tạo trọn bộ hồ sơ mới.",
    arguments: [
      {
        name: "rawText",
        description: "Nội dung ghi chú thô về bệnh nhân mới (giọng nói chuyển chữ hoặc gạch đầu dòng).",
        required: true,
      },
    ],
  },
  {
    name: "quick_followup_from_text",
    description:
      "Phân tích ghi chú buổi tái khám và gọi quick_followup để cập nhật SOAP, NPRS, ROM/MMT và nhật ký bài tập.",
    arguments: [
      {
        name: "patientName",
        description: "Tên hoặc mã bệnh nhân.",
        required: true,
      },
      {
        name: "rawText",
        description: "Nội dung buổi tái khám (đau, chỉ số đo, bài tập đã làm, kế hoạch).",
        required: true,
      },
    ],
  },
  {
    name: "draft_soap_for_review",
    description:
      "Chuyển ghi chú thô thành bản nháp SOAP (saveAsDraft: true) để chuyên viên kiểm tra trên giao diện Evolve trước khi lưu chính thức.",
    arguments: [
      {
        name: "patientName",
        description: "Tên hoặc mã bệnh nhân.",
        required: true,
      },
      {
        name: "rawText",
        description: "Nội dung ghi chú thô của buổi khám.",
        required: true,
      },
    ],
  },
];

const RESOURCE_DEFINITIONS = [
  {
    uri: "evolve://catalog",
    name: "Clinical Catalog",
    description: "Danh mục giai đoạn, loại ghi chú, loại chỉ số đo và đơn vị mặc định của Evolve.",
    mimeType: "application/json",
  },
  {
    uri: "evolve://patients",
    name: "Patient List",
    description: "Danh sách tóm tắt toàn bộ hồ sơ bệnh nhân hiện có.",
    mimeType: "application/json",
  },
];

export function createMcpHandler({ db }) {
  function audit(actor, toolName, detail) {
    try {
      db.logAudit({
        actorCodeId: actor?.codeId || null,
        actorLabel: actor?.label || "MCP",
        action: `mcp.${toolName}`,
        detail,
        ip: actor?.ip || "mcp",
      });
    } catch {
      // Never break tool execution if audit write fails.
    }
  }

  function executeTool(name, args = {}, actor = {}) {
    if (!args || typeof args !== "object" || Array.isArray(args)) {
      throw toolError(400, "Tham số tool (arguments) phải là object.");
    }

    switch (name) {
      case "get_clinical_catalog":
        return buildCatalog();

      case "list_patients": {
        const { version, data } = db.getData();
        const patients = summarizePatientList(data.patients, {
          search: args.search || "",
          includeSamples: args.includeSamples !== false,
        });
        return { version, count: patients.length, patients };
      }

      case "get_patient": {
        const { version, data } = db.getData();
        const p = findPatientOrThrow(data, args.patientId);
        const vis = visiblePhases(p).map((ph) => ({
          ...formatPhaseSummary(p, ph),
          programs: (ph.programs || []).map((pr) => ({
            id: pr.id,
            name: pr.name,
            start: pr.start,
            notes: pr.notes,
            exerciseCount: pr.ex?.length || 0,
            exercises: pr.ex || [],
            trackingDays: Object.keys(pr.tracking || {}).sort(),
          })),
        }));
        return {
          version,
          patient: {
            id: p.id,
            name: p.name,
            condition: p.condition || "",
            therapist: p.therapist || "",
            start: p.start || "",
            status: p.status,
            goals: p.goals || "",
            maintenanceEnabled: Boolean(p.maintenanceEnabled),
            isSample: isSamplePatient(p),
          },
          phases: vis,
          metrics: measurements(p.notes || []),
          notes: sortedNotes(p).map((n) => ({
            id: n.id,
            type: n.type,
            date: n.date,
            physio: n.physio || "",
            phase: n.phase || "",
            phaseName: n.phaseName || "",
            pain: n.pain,
            feedback: n.feedback || "",
            assessment: n.assessment || "",
            objectiveCount: n.objective?.length || 0,
          })),
        };
      }

      case "create_patient": {
        const code = String(args.code ?? "").trim();
        const name = String(args.name ?? "").trim();
        if (!/^[a-zA-Z0-9_-]+$/.test(code)) {
          throw toolError(400, "Mã hồ sơ chỉ gồm chữ, số, - hoặc _.");
        }
        if (!name) throw toolError(400, "Nhập tên hiển thị cho bệnh nhân.");
        const status = args.status || "Đang điều trị";
        if (!PATIENT_STATUSES.includes(status)) {
          throw toolError(400, "Trạng thái hồ sơ không hợp lệ.");
        }

        const { version, result } = db.mutateData((data) => {
          if (data.patients.some((p) => p.id === code)) {
            throw toolError(409, `Mã hồ sơ "${code}" đã tồn tại.`);
          }
          const patient = ensurePatient({
            id: code,
            name,
            condition: String(args.condition ?? "").trim(),
            therapist: String(args.therapist ?? "").trim(),
            start: String(args.start || todayDate()).trim(),
            status,
            goals: String(args.goals ?? "").trim(),
            phases: [],
            notes: [],
          });
          if (Array.isArray(args.phaseKeys) && args.phaseKeys.length) {
            const ids = args.phaseKeys
              .map((k) => patient.phases.find((ph) => ph.key === k)?.id)
              .filter(Boolean);
            if (ids.length) setPlan(patient, data.phaseDrafts, ids);
          }
          data.patients.push(patient);
          return {
            id: patient.id,
            name: patient.name,
            status: patient.status,
            phases: visiblePhases(patient).map((ph) => formatPhaseSummary(patient, ph)),
          };
        });
        audit(actor, "create_patient", `Tạo hồ sơ ${code}`);
        return { version, patient: result };
      }

      case "update_patient": {
        const { version, result } = db.mutateData((data) => {
          const p = findPatientOrThrow(data, args.patientId);
          for (const field of ["name", "condition", "therapist", "start", "goals"]) {
            if (args[field] !== undefined) p[field] = String(args[field]).trim();
          }
          if (!p.name) throw toolError(400, "Tên hiển thị không được để trống.");
          if (args.status !== undefined) {
            if (!PATIENT_STATUSES.includes(args.status)) {
              throw toolError(400, "Trạng thái hồ sơ không hợp lệ.");
            }
            p.status = args.status;
          }
          return {
            id: p.id,
            name: p.name,
            condition: p.condition || "",
            therapist: p.therapist || "",
            start: p.start || "",
            status: p.status,
            goals: p.goals || "",
          };
        });
        audit(actor, "update_patient", `Cập nhật hồ sơ ${args.patientId}`);
        return { version, patient: result };
      }

      case "delete_patient": {
        if (actor?.role !== "admin") {
          throw toolError(403, "Chỉ quản trị viên mới có quyền xóa hồ sơ bệnh nhân.");
        }
        const res = db.deletePatient(String(args.patientId ?? "").trim());
        audit(actor, "delete_patient", `Xóa hồ sơ ${args.patientId}`);
        return {
          version: res.version,
          deletedId: args.patientId,
          remainingCount: res.data.patients.length,
        };
      }

      case "update_rehab_plan": {
        const { version, result } = db.mutateData((data) => {
          const p = findPatientOrThrow(data, args.patientId);
          let accepted = true;
          if (Array.isArray(args.phaseKeys)) {
            const ids = args.phaseKeys.map((k) => {
              const ph = p.phases.find((z) => z.key === k);
              if (!ph) throw toolError(400, `phaseKey không hợp lệ: "${k}".`);
              return ph.id;
            });
            accepted = setPlan(p, data.phaseDrafts, ids);
          } else if (args.phaseCount !== undefined) {
            const count = Number(args.phaseCount);
            if (!Number.isInteger(count) || count < 1 || count > PHASES.length) {
              throw toolError(400, "phaseCount phải từ 1 đến 5.");
            }
            const ids = PHASES.slice(0, count).map(
              ([k]) => p.phases.find((ph) => ph.key === k).id,
            );
            accepted = setPlan(p, data.phaseDrafts, ids);
          }
          if (args.enableMaintenance) {
            maintenance(p);
          }
          if (Array.isArray(args.schedules)) {
            for (const item of args.schedules) {
              const ph = findPhaseOrThrow(p, {
                phaseId: item.phaseId,
                phaseKey: item.phaseKey,
              });
              ph.schedule = normalizeScheduleInput(item);
            }
          }
          return {
            acceptedFullPlanChange: accepted,
            phases: visiblePhases(p).map((ph) => formatPhaseSummary(p, ph)),
          };
        });
        audit(actor, "update_rehab_plan", `Cập nhật lộ trình ${args.patientId}`);
        return { version, ...result };
      }

      case "update_phase": {
        const { version, result } = db.mutateData((data) => {
          const p = findPatientOrThrow(data, args.patientId);
          const ph = findPhaseOrThrow(p, {
            phaseId: args.phaseId,
            phaseKey: args.phaseKey,
          }, true);
          if (args.goal !== undefined) ph.goal = String(args.goal);
          if (args.schedule !== undefined) {
            ph.schedule = normalizeScheduleInput(args.schedule);
          }
          if (args.status !== undefined) {
            if (!PHASE_STATUSES.includes(args.status)) {
              throw toolError(400, "Trạng thái giai đoạn không hợp lệ.");
            }
            if (
              args.status === "Hoàn thành" &&
              !p.notes.some((n) => n.phase === ph.id && n.type === types[3])
            ) {
              throw toolError(
                400,
                "Cần lưu End-of-Phase Report trước khi đánh dấu hoàn thành phase.",
              );
            }
            if (args.status === "Đang thực hiện") activate(p, ph);
            else ph.status = args.status;
          }
          return formatPhaseSummary(p, ph);
        });
        audit(actor, "update_phase", `Cập nhật giai đoạn ${result.key} của ${args.patientId}`);
        return { version, phase: result };
      }

      case "list_notes": {
        const { version, data } = db.getData();
        const p = findPatientOrThrow(data, args.patientId);
        let targetPhaseId = null;
        if (args.phaseId || args.phaseKey) {
          targetPhaseId = findPhaseOrThrow(p, {
            phaseId: args.phaseId,
            phaseKey: args.phaseKey,
          }).id;
        }
        const targetType = args.type ? resolveNoteType(args.type) : null;
        const notes = sortedNotes(p).filter(
          (n) =>
            (!targetPhaseId || n.phase === targetPhaseId) &&
            (!targetType || n.type === targetType),
        );
        return { version, count: notes.length, notes };
      }

      case "create_or_update_note": {
        const noteType = resolveNoteType(args.type);
        const requiresPhase = ![types[0], types[4]].includes(noteType);
        const { version, result } = db.mutateData((data) => {
          const p = findPatientOrThrow(data, args.patientId);
          let existing = null;
          if (args.noteId) {
            existing = p.notes.find((n) => n.id === args.noteId) || null;
          }
          const ph = requiresPhase
            ? findPhaseOrThrow(
                p,
                {
                  phaseId: args.phaseId || existing?.phase,
                  phaseKey: args.phaseKey,
                },
                true,
              )
            : null;
          if (ph) {
            if (ph.key === "maintenance") p.maintenanceEnabled = true;
            else if (!p.plan.includes(ph.id)) p.plan.push(ph.id);
          }

          const draft = existing
            ? structuredClone(existing)
            : blank(p, noteType, ph);
          draft.type = noteType;
          draft.phase = requiresPhase ? ph.id : "";
          applyNoteFields(draft, args, p);

          if (args.saveAsDraft) {
            const key = draftKey(p.id, draft.type, draft.phase);
            data.phaseDrafts[key] = draft;
            return { savedAs: "draft", draftKey: key, note: draft };
          }

          const saved = recordNote(p, draft);
          return { savedAs: "note", note: saved };
        });
        audit(
          actor,
          "create_or_update_note",
          `${result.savedAs === "draft" ? "Lưu nháp" : "Lưu ghi chú"} ${noteType} cho ${args.patientId}`,
        );
        return { version, ...result };
      }

      case "get_metrics_summary": {
        const { version, data } = db.getData();
        const p = findPatientOrThrow(data, args.patientId);
        let phaseId;
        if (args.phaseId || args.phaseKey) {
          phaseId = findPhaseOrThrow(p, {
            phaseId: args.phaseId,
            phaseKey: args.phaseKey,
          }).id;
        }
        return {
          version,
          patientId: p.id,
          phaseId: phaseId || null,
          metrics: measurements(p.notes || [], phaseId),
        };
      }

      case "create_or_update_program": {
        const { version, result } = db.mutateData((data) => {
          const p = findPatientOrThrow(data, args.patientId);
          const ph = findPhaseOrThrow(
            p,
            { phaseId: args.phaseId, phaseKey: args.phaseKey },
            true,
          );
          if (ph.key === "maintenance") p.maintenanceEnabled = true;
          else if (!p.plan.includes(ph.id)) p.plan.push(ph.id);

          const program = upsertProgram(ph, args);
          return { phaseId: ph.id, phaseKey: ph.key, program };
        });
        audit(
          actor,
          "create_or_update_program",
          `Lưu chương trình "${result.program.name}" cho ${args.patientId}`,
        );
        return { version, ...result };
      }

      case "record_exercise_tracking": {
        const day = String(args.date ?? "").trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
          throw toolError(400, "Ngày tập phải theo định dạng YYYY-MM-DD.");
        }
        const { version, result } = db.mutateData((data) => {
          const p = findPatientOrThrow(data, args.patientId);
          let ph = null;
          if (args.phaseId || args.phaseKey) {
            ph = findPhaseOrThrow(p, {
              phaseId: args.phaseId,
              phaseKey: args.phaseKey,
            });
          } else {
            ph = p.phases.find((z) =>
              z.programs.some((pr) => pr.id === args.programId),
            );
          }
          if (!ph) throw toolError(404, `Không tìm thấy chương trình "${args.programId}".`);
          const pr = ph.programs.find((z) => z.id === args.programId);
          if (!pr) throw toolError(404, `Không tìm thấy chương trình "${args.programId}".`);

          const entry = createDay(pr, day);
          if (args.note !== undefined) {
            updateTrack(ph, pr.id, day, null, "note", String(args.note));
          }
          for (const item of args.entries || []) {
            let exId = item.exerciseId;
            if (!exId && item.exerciseName) {
              const target = folded(item.exerciseName);
              exId = entry.ex.find((e) => folded(e.name) === target)?.id;
            }
            if (!exId) {
              throw toolError(
                400,
                `Không tìm thấy bài tập "${item.exerciseName || item.exerciseId || ""}".`,
              );
            }
            if (item.actual !== undefined) {
              updateTrack(ph, pr.id, day, exId, "actual", String(item.actual));
            }
            if (item.state !== undefined) {
              if (!TRACKING_STATES.includes(item.state)) {
                throw toolError(400, `Trạng thái tập không hợp lệ: "${item.state}".`);
              }
              updateTrack(ph, pr.id, day, exId, "state", item.state);
            }
          }
          return { phaseId: ph.id, programId: pr.id, tracking: pr.tracking[day] };
        });
        audit(
          actor,
          "record_exercise_tracking",
          `Ghi nhật ký tập ${day} (${args.programId}) cho ${args.patientId}`,
        );
        return { version, ...result };
      }

      case "quick_intake": {
        const name = String(args.name ?? "").trim();
        if (!name) throw toolError(400, "Nhập tên hiển thị cho bệnh nhân.");
        const status = args.status || "Đang điều trị";
        if (!PATIENT_STATUSES.includes(status)) {
          throw toolError(400, "Trạng thái hồ sơ không hợp lệ.");
        }
        const { version, result } = db.mutateData((data) => {
          const code = args.code
            ? String(args.code).trim()
            : generateUniquePatientCode(data.patients);
          if (!/^[a-zA-Z0-9_-]+$/.test(code)) {
            throw toolError(400, "Mã hồ sơ chỉ gồm chữ, số, - hoặc _.");
          }
          if (data.patients.some((p) => p.id === code)) {
            throw toolError(409, `Mã hồ sơ "${code}" đã tồn tại.`);
          }
          const patient = ensurePatient({
            id: code,
            name,
            condition: String(args.condition ?? "").trim(),
            therapist: String(args.therapist ?? "").trim(),
            start: String(args.start || args.initialNote?.date || todayDate()).trim(),
            status,
            goals: String(args.goals ?? "").trim(),
            phases: [],
            notes: [],
          });

          if (Array.isArray(args.phaseKeys) && args.phaseKeys.length) {
            const ids = args.phaseKeys.map((k) => {
              const ph = patient.phases.find((z) => z.key === k);
              if (!ph) throw toolError(400, `phaseKey không hợp lệ: "${k}".`);
              return ph.id;
            });
            setPlan(patient, data.phaseDrafts, ids);
          } else if (args.phaseCount !== undefined) {
            const count = Number(args.phaseCount);
            if (!Number.isInteger(count) || count < 1 || count > PHASES.length) {
              throw toolError(400, "phaseCount phải từ 1 đến 5.");
            }
            const ids = PHASES.slice(0, count).map(
              ([k]) => patient.phases.find((ph) => ph.key === k).id,
            );
            setPlan(patient, data.phaseDrafts, ids);
          }

          if (Array.isArray(args.schedules)) {
            for (const item of args.schedules) {
              const ph = findPhaseOrThrow(patient, { phaseKey: item.phaseKey });
              ph.schedule = normalizeScheduleInput(item);
            }
          }

          let savedProgram = null;
          if (args.program) {
            const ph = findPhaseOrThrow(
              patient,
              { phaseKey: args.program.phaseKey },
              true,
            );
            if (ph.key === "maintenance") patient.maintenanceEnabled = true;
            else if (!patient.plan.includes(ph.id)) patient.plan.push(ph.id);
            savedProgram = {
              phaseKey: ph.key,
              ...upsertProgram(ph, args.program),
            };
          }

          let initialNoteResult = null;
          if (args.initialNote) {
            const draft = blank(patient, types[0], null);
            draft.date = args.initialNote.date
              ? String(args.initialNote.date).trim()
              : patient.start;
            applyNoteFields(draft, args.initialNote, patient);
            if (args.initialNote.saveAsDraft) {
              const key = draftKey(patient.id, types[0], "");
              data.phaseDrafts[key] = draft;
              initialNoteResult = { savedAs: "draft", draftKey: key, note: draft };
            } else {
              const saved = recordNote(patient, draft);
              initialNoteResult = { savedAs: "note", note: saved };
            }
          }

          data.patients.push(patient);
          if (args.selectPatient !== false) {
            data.selected = patient.id;
          }

          return {
            patient: {
              id: patient.id,
              name: patient.name,
              condition: patient.condition,
              therapist: patient.therapist,
              start: patient.start,
              status: patient.status,
              goals: patient.goals,
            },
            phases: visiblePhases(patient).map((ph) => formatPhaseSummary(patient, ph)),
            program: savedProgram,
            initialNote: initialNoteResult,
          };
        });
        audit(actor, "quick_intake", `Nhập nhanh ca mới ${result.patient.id}`);
        return { version, ...result };
      }

      case "quick_followup": {
        const { version, result } = db.mutateData((data) => {
          const p = resolvePatientByIdOrQuery(data, {
            patientId: args.patientId,
            patientQuery: args.patientQuery,
          });
          const ph = findPhaseOrThrow(
            p,
            { phaseId: args.phaseId, phaseKey: args.phaseKey },
            true,
          );
          if (ph.key === "maintenance") p.maintenanceEnabled = true;
          else if (!p.plan.includes(ph.id)) p.plan.push(ph.id);

          const visitDate = args.date ? String(args.date).trim() : todayDate();
          const trackingUpdated = [];
          const touchedProgramIds = [];

          if (Array.isArray(args.tracking)) {
            for (const item of args.tracking) {
              let pr = null;
              if (item.programId) {
                pr = ph.programs.find((z) => z.id === item.programId);
              } else if (item.programName) {
                const target = folded(item.programName);
                pr = ph.programs.find((z) => folded(z.name).includes(target));
              }
              if (!pr) {
                throw toolError(
                  404,
                  `Không tìm thấy chương trình "${item.programName || item.programId || ""}" trong giai đoạn ${ph.key}.`,
                );
              }
              const dayEntry = createDay(pr, visitDate);
              if (item.note !== undefined) {
                updateTrack(ph, pr.id, visitDate, null, "note", String(item.note));
              }
              for (const row of item.entries || []) {
                let exId = row.exerciseId;
                if (!exId && row.exerciseName) {
                  const target = folded(row.exerciseName);
                  exId = dayEntry.ex.find((e) => folded(e.name).includes(target))?.id;
                }
                if (!exId) {
                  throw toolError(
                    400,
                    `Không tìm thấy bài tập "${row.exerciseName || row.exerciseId || ""}" trong chương trình "${pr.name}".`,
                  );
                }
                if (row.actual !== undefined) {
                  updateTrack(ph, pr.id, visitDate, exId, "actual", String(row.actual));
                }
                if (row.state !== undefined) {
                  if (!TRACKING_STATES.includes(row.state)) {
                    throw toolError(400, `Trạng thái tập không hợp lệ: "${row.state}".`);
                  }
                  updateTrack(ph, pr.id, visitDate, exId, "state", row.state);
                }
              }
              if (!touchedProgramIds.includes(pr.id)) touchedProgramIds.push(pr.id);
              trackingUpdated.push({ programId: pr.id, programName: pr.name, date: visitDate });
            }
          }

          const draft = blank(p, types[1], ph);
          draft.date = visitDate;
          applyNoteFields(draft, args, p);

          if (args.copyPreviousMeasurements && args.saveAsDraft) {
            const history = sortedNotes(p).filter(
              (n) => n.date <= visitDate && n.objective?.length,
            );
            const prev =
              history.find((n) => n.phase === ph.id) ||
              history.find((n) => n.type === types[0]) ||
              history[0];
            if (prev) {
              const seen = new Set(draft.objective.map(objectiveIdentity));
              for (const o of prev.objective) {
                const key = objectiveIdentity(o);
                if (!seen.has(key)) {
                  draft.objective.push({
                    kind: o.kind,
                    name: o.name,
                    side: o.side || "—",
                    value: "",
                    unit: o.unit || "",
                  });
                  seen.add(key);
                }
              }
            }
          }

          if (args.programIds === undefined && touchedProgramIds.length) {
            draft.programIds = touchedProgramIds;
          }

          let savedAs = "note";
          let savedNote;
          if (args.saveAsDraft) {
            const key = draftKey(p.id, types[1], ph.id);
            data.phaseDrafts[key] = draft;
            savedAs = "draft";
            savedNote = draft;
          } else {
            savedNote = recordNote(p, draft);
          }

          if (args.selectPatient !== false) {
            data.selected = p.id;
          }

          return {
            patientId: p.id,
            patientName: p.name,
            phaseId: ph.id,
            phaseKey: ph.key,
            savedAs,
            note: savedNote,
            trackingUpdated,
            metricsDelta: buildMetricsDelta(p.notes),
          };
        });
        audit(
          actor,
          "quick_followup",
          `${result.savedAs === "draft" ? "Nháp" : "Ghi"} tái khám cho ${result.patientId}`,
        );
        return { version, ...result };
      }

      case "batch_import_notes": {
        if (!Array.isArray(args.notes) || !args.notes.length) {
          throw toolError(400, "Danh sách notes phải có ít nhất 1 ghi chú.");
        }
        const { version, result } = db.mutateData((data) => {
          const p = findPatientOrThrow(data, args.patientId);
          const ordered = args.notes
            .map((item, idx) => ({ item, idx }))
            .sort(
              (a, b) =>
                String(a.item.date || "").localeCompare(String(b.item.date || "")) ||
                a.idx - b.idx,
            );
          const noteIds = [];
          for (const { item } of ordered) {
            const noteType = resolveNoteType(item.type);
            const requiresPhase = ![types[0], types[4]].includes(noteType);
            const ph = requiresPhase
              ? findPhaseOrThrow(
                  p,
                  { phaseId: item.phaseId, phaseKey: item.phaseKey },
                  true,
                )
              : null;
            if (ph) {
              if (ph.key === "maintenance") p.maintenanceEnabled = true;
              else if (!p.plan.includes(ph.id)) p.plan.push(ph.id);
            }
            const draft = blank(p, noteType, ph);
            draft.phase = requiresPhase ? ph.id : "";
            applyNoteFields(draft, item, p);
            const saved = recordNote(p, draft);
            noteIds.push(saved.id);
          }
          return {
            patientId: p.id,
            importedCount: noteIds.length,
            noteIds,
          };
        });
        audit(
          actor,
          "batch_import_notes",
          `Nhập hàng loạt ${result.importedCount} ghi chú cho ${result.patientId}`,
        );
        return { version, ...result };
      }

      default:
        throw toolError(404, `Tool không tồn tại: "${name}".`);
    }
  }

  function handleMessage(msg, actor = {}) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
      return {
        jsonrpc: "2.0",
        id: msg?.id ?? null,
        error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." },
      };
    }

    const { id, method, params } = msg;
    const isNotification = id === undefined;

    if (method === "notifications/initialized" || method === "notifications/cancelled") {
      return null;
    }

    try {
      if (method === "initialize") {
        const requested = params?.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested)
          ? requested
          : DEFAULT_PROTOCOL;
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: { name: "evolve-clinical-notes", version: "1.0.0" },
            instructions: INSTRUCTIONS,
          },
        };
      }

      if (method === "ping") {
        return { jsonrpc: "2.0", id, result: {} };
      }

      if (method === "tools/list") {
        return { jsonrpc: "2.0", id, result: { tools: TOOL_DEFINITIONS } };
      }

      if (method === "tools/call") {
        const toolName = params?.name;
        const toolArgs = params?.arguments ?? {};
        try {
          const result = executeTool(toolName, toolArgs, actor);
          return {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
              structuredContent: result,
              isError: false,
            },
          };
        } catch (err) {
          return {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: err?.message || "Lỗi thực thi tool." }],
              isError: true,
            },
          };
        }
      }

      if (method === "resources/list") {
        return { jsonrpc: "2.0", id, result: { resources: RESOURCE_DEFINITIONS } };
      }

      if (method === "prompts/list") {
        return { jsonrpc: "2.0", id, result: { prompts: PROMPT_DEFINITIONS } };
      }

      if (method === "prompts/get") {
        const promptName = params?.name;
        const promptArgs = params?.arguments || {};
        if (promptName === "quick_intake_from_text") {
          const rawText = String(promptArgs.rawText || "").trim();
          return {
            jsonrpc: "2.0",
            id,
            result: {
              description: "Phân tích ghi chú khám ban đầu tiếng Việt và gọi quick_intake.",
              messages: [
                {
                  role: "user",
                  content: {
                    type: "text",
                    text: `Hãy trích xuất thông tin từ ghi chú lâm sàng dưới đây và gọi tool quick_intake để tạo trọn bộ hồ sơ mới (bệnh nhân, lộ trình phaseKeys/schedules, chương trình bài tập nếu có, và phiếu khám ban đầu với NPRS 0-10 cùng chỉ số ROM độ / MMT /5 / Special test / Functional test). Chỉ hỏi lại nếu thiếu tên bệnh nhân.\n\nGhi chú:\n${rawText}`,
                  },
                },
              ],
            },
          };
        }
        if (promptName === "quick_followup_from_text") {
          const patientName = String(promptArgs.patientName || "").trim();
          const rawText = String(promptArgs.rawText || "").trim();
          return {
            jsonrpc: "2.0",
            id,
            result: {
              description: "Phân tích buổi tái khám và gọi quick_followup.",
              messages: [
                {
                  role: "user",
                  content: {
                    type: "text",
                    text: `Hãy gọi tool quick_followup cho bệnh nhân "${patientName}" (dùng patientQuery nếu chưa biết patientId) để ghi nhận đầy đủ phản hồi, điểm đau NPRS, các chỉ số ROM/MMT/test mới, nhận định, can thiệp, kế hoạch và tracking bài tập (nếu có). Sau đó tóm tắt ngắn gọn metricsDelta.\n\nGhi chú buổi khám:\n${rawText}`,
                  },
                },
              ],
            },
          };
        }
        if (promptName === "draft_soap_for_review") {
          const patientName = String(promptArgs.patientName || "").trim();
          const rawText = String(promptArgs.rawText || "").trim();
          return {
            jsonrpc: "2.0",
            id,
            result: {
              description: "Tạo bản nháp SOAP để chuyên viên duyệt trước khi lưu.",
              messages: [
                {
                  role: "user",
                  content: {
                    type: "text",
                    text: `Hãy gọi tool quick_followup với saveAsDraft: true và copyPreviousMeasurements: true cho bệnh nhân "${patientName}" dựa trên ghi chú thô sau, để chuyên viên kiểm tra trên giao diện Evolve rồi bấm Lưu.\n\nGhi chú:\n${rawText}`,
                  },
                },
              ],
            },
          };
        }
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: `Prompt not found: ${promptName}` },
        };
      }

      if (method === "resources/read") {
        const uri = params?.uri;
        if (uri === "evolve://catalog") {
          return {
            jsonrpc: "2.0",
            id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: "application/json",
                  text: JSON.stringify(buildCatalog(), null, 2),
                },
              ],
            },
          };
        }
        if (uri === "evolve://patients") {
          const { version, data } = db.getData();
          return {
            jsonrpc: "2.0",
            id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: "application/json",
                  text: JSON.stringify(
                    { version, patients: summarizePatientList(data.patients) },
                    null,
                    2,
                  ),
                },
              ],
            },
          };
        }
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32002, message: `Resource not found: ${uri}` },
        };
      }

      if (isNotification) return null;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
    } catch (err) {
      if (isNotification) return null;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32603, message: err?.message || "Internal error." },
      };
    }
  }

  return {
    handleMessage,
    tools: TOOL_DEFINITIONS,
    resources: RESOURCE_DEFINITIONS,
    prompts: PROMPT_DEFINITIONS,
  };
}
