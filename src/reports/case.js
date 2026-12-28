// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
import { types, phaseLabel, phaseName, isSamplePatient } from "../domain/catalog.js";
import { fmt } from "../shared/format.js";
import { timing } from '../domain/schedule.js';
import { visiblePhases } from "../domain/phases.js";
import { reportModel } from "./note.js";
import { valueText, measurementConditions, REPORT_VI } from "./shared.js";
export function caseReportModel(x) {
  const ns = [...x.notes].sort((a, b) => a.date.localeCompare(b.date)),
    phs = visiblePhases(x),
    initial = ns.find((n) => n.type === types[0]),
    final = ns.filter((n) => n.type === types[4]).at(-1),
    follow = ns.filter((n) => n.type === types[1]),
    last = final || ns.at(-1);
  const meta = [
    ["Bệnh nhân", x.name],
    ["Mã hồ sơ", x.id],
    ["Kỹ thuật viên", x.therapist],
    ["Ngày bắt đầu", fmt(x.start)],
    ["Báo cáo đến ngày", fmt(ns.at(-1)?.date)],
    ["Tình trạng / Status", x.status],
  ];
  const blocks = [],
    h = (text) => blocks.push({ kind: "heading", text }),
    para = (text) => {
      if (text !== undefined && text !== null && String(text).trim() !== "")
        blocks.push({ kind: "paragraph", text: String(text) });
    },
    table = (headers, rows, widths) => {
      if (rows.length)
        blocks.push({
          kind: "table",
          headers,
          rows: rows.map((r) => r.map(valueText)),
          widths,
        });
    },
    br = () => blocks.push({ kind: "pagebreak" });
  const key = (o) => [o.kind, o.name, o.side, o.unit].join("|");
  const isSample = isSamplePatient(x);
  h("Tổng quan hồ sơ");
  para(x.condition);
  para(x.goals);
  if (isSample)
    para(
      "Hồ sơ mô phỏng, không phải hồ sơ y tế và không phải phác đồ, đơn bài tập hay giấy xác nhận đủ điều kiện thi đấu. Mọi thông số và kết quả đều là dữ liệu giả định.",
    );
  para(
    ns.length +
      " ghi chú · " +
      follow.length +
      " buổi tái khám · " +
      phs.length +
      " giai đoạn · " +
      phs.reduce((s, ph) => s + ph.programs.length, 0) +
      " chương trình bài tập.",
  );
  if (initial && last) {
    h("So sánh đầu và cuối đợt");
    const a = initial.objective || [],
      b = last.objective || [],
      rows = [["Pain NPRS (/10)", initial.pain, last.pain]];
    for (const k of new Set([...a, ...b].map(key))) {
      const v = a.find((o) => key(o) === k) || b.find((o) => key(o) === k);
      rows.push([
        [
          v.kind,
          v.name,
          v.side === "—" ? "" : v.side,
          v.unit && "(" + v.unit + ")",
        ]
          .filter(Boolean)
          .join(" · "),
        a.find((o) => key(o) === k)?.value,
        b.find((o) => key(o) === k)?.value,
      ]);
    }
    table(["Chỉ số", fmt(initial.date), fmt(last.date)], rows, [0.6, 0.2, 0.2]);
  }
  h("Lộ trình phục hồi");
  table(
    ["Giai đoạn", "Tên giai đoạn", "Từ - đến", "Trạng thái"],
    phs.map((ph) => {
      const v = ns.filter((n) => n.phase === ph.id);
      return [
        phaseLabel(ph),
        phaseName(ph.name),
        v.length ? fmt(v[0].date) + " - " + fmt(v.at(-1).date) : "—",
        ph.status,
      ];
    }),
    [0.16, 0.37, 0.28, 0.19],
  );
  for (const visit of ns.filter((n) => n.type === types[0])) {
    br();
    h("Khám ban đầu · " + fmt(visit.date));
    blocks.push(...reportModel(x, visit).blocks);
  }
  for (const ph of phs) {
    br();
    h(phaseLabel(ph) + " · " + phaseName(ph.name));
    para("Mục tiêu: " + (ph.goal || "Chưa ghi nhận"));
    const pn = ns.filter(
      (n) => n.phase === ph.id && ![types[0], types[4]].includes(n.type),
    );
    para(
      "Trạng thái: " +
        ph.status +
        " · " +
        pn.filter((n) => n.type === types[1]).length +
          " buổi tái khám · " +
        ph.programs.length +
        " chương trình",
    );
    if (pn.length) {
      const keys = [...new Set(pn.flatMap((n) => n.objective || []).map(key))];
      const head = [
        "Chỉ số",
        ...pn.map(
          (n) =>
            fmt(n.date) +
            " · " +
            (n.type === types[2]
               ? "Đánh giá"
              : n.type === types[3]
                ? "Cuối kỳ"
                : n.type === types[1]
                  ? "Tái khám"
                  : "Ghi chú"),
        ),
      ];
      const rows = [["Pain NPRS (/10)", ...pn.map((n) => n.pain)]];
      for (const k of keys) {
        const z = pn
          .flatMap((n) => n.objective || [])
          .find((o) => key(o) === k);
        rows.push([
          [
            z.kind,
            z.name,
            z.side === "—" ? "" : z.side,
            z.unit && "(" + z.unit + ")",
          ]
            .filter(Boolean)
            .join(" · "),
          ...pn.map(
            (n) => (n.objective || []).find((o) => key(o) === k)?.value,
          ),
        ]);
      }
      // Limit equal-width columns to batches of 5 dates for longer cases.
      for (let a = 0; a < pn.length; a += 5) {
        const end = Math.min(pn.length, a + 5),
          b = end - a;
        table(
          [head[0], ...head.slice(a + 1, end + 1)],
          rows.map((r) => [r[0], ...r.slice(a + 1, end + 1)]),
          [0.42, ...Array(b).fill(0.58 / b)],
        );
      }
      h("Đánh giá và ghi chú từng buổi");
      for (const n of pn) {
        para((REPORT_VI[types.indexOf(n.type)]||n.type) + " | " + fmt(n.date) + " | " + n.physio);
        const schedule = timing(n.phaseSchedule);
        if (schedule) para('Lịch dự kiến: ' + schedule);
        if (n.feedback) para("S: " + n.feedback);
        if (n.history) para("Tiền sử: " + n.history);
        measurementConditions(n).forEach(para);
        if (n.assessment) para("A: " + n.assessment);
        if (n.goals) para("Mục tiêu: " + n.goals);
        if (n.intervention) para("Can thiệp: " + n.intervention);
        if (n.response) para("Đáp ứng: " + n.response);
        if (n.plan) para("P: " + n.plan);
        if (n.next) para("Hẹn đánh giá lại: " + n.next);
        if (n.phaseOutcome) para("Kết quả giai đoạn: " + n.phaseOutcome);
        const names = (n.programIds || []).map(
          (id) =>
            n.snapshots?.find((z) => z.id === id)?.name ||
            ph.programs.find((z) => z.id === id)?.name ||
            id,
        );
        if (names.length) para("Chương trình: " + names.join("; "));
      }
    }
    if (ph.programs.length) {
      h("Bài tập và theo dõi theo ngày");
      for (const pr of ph.programs) {
        para(pr.name + " | Từ " + fmt(pr.start));
        if (pr.notes) para(pr.notes);
        const days = Object.values(pr.tracking || {}).sort((a, b) =>
          a.date.localeCompare(b.date),
        );
        const rows = pr.ex.map((e) => [
          e.name,
          [e.set && e.set + " sets", e.rep, e.load, e.freq]
            .filter(Boolean)
            .join(" / "),
          e.note || "—",
        ]);
        table(["Bài tập", "Liều dự kiến", "Lưu ý"], rows, [0.32, 0.43, 0.25]);
        if (days.length) {
          const tr = [];
          days.forEach((d) => {
            d.ex.forEach((e) =>
              tr.push([
                fmt(d.date),
                e.name,
                [e.set, e.rep, e.load].filter(Boolean).join(" / "),
                e.actual,
                e.state,
              ]),
            );
            if (d.note) para("Tracking " + fmt(d.date) + ": " + d.note);
          });
          table(
            ["Ngày", "Bài tập", "Kế hoạch", "Thực tế", "Trạng thái"],
            tr,
            [0.15, 0.26, 0.24, 0.19, 0.16],
          );
        } else para("Chưa có dữ liệu theo dõi.");
      }
    }
  }
  for (const visit of ns.filter((n) => n.type === types[4])) {
    br();
    h("Kết thúc điều trị · " + fmt(visit.date));
    blocks.push(...reportModel(x, visit).blocks);
  }
  if (x.id === "EV-DEMO-FOOTBALL") {
    h("Tài liệu tham khảo chung (không phải nguồn của số liệu giả định)");
    para(
      "NICE NG59: Low back pain and sciatica in over 16s, recommendations. https://www.nice.org.uk/guidance/NG59/chapter/Recommendations",
    );
    para(
      "MedlinePlus: Returning to sports after a back injury. https://medlineplus.gov/ency/patientinstructions/000518.htm",
    );
    para(
      "Cấu trúc 5 phase, lựa chọn bài tập, liều, lịch buổi, chỉ số và diễn biến được tạo riêng để thử nghiệm biểu mẫu Evolve, không phải lộ trình được hai nguồn quy định.",
    );
  }
  return {
    isSample,
    title: "Hồ sơ phục hồi chức năng",
    subtitle: isSample
      ? "Hồ sơ mẫu tham khảo toàn bộ đợt điều trị"
      : "Tổng hợp hồ sơ toàn bộ đợt điều trị",
    meta,
    blocks,
    physio: x.therapist || "Kỹ thuật viên",
    date: ns.at(-1)?.date || x.start,
    filename: "Evolve_" + x.id + "_Full_Rehabilitation_Case.pdf",
  };
}
