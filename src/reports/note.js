// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
import { types, phaseLabel, phaseName, isSamplePatient } from "../domain/catalog.js";
import { fmt } from "../shared/format.js";
import { timing } from '../domain/schedule.js';
import { sortedNotes } from "../domain/drafts.js";
import { valueText, REPORT_NAMES, REPORT_VI } from "./shared.js";
export function reportModel(x, n) {
  const ph = x.phases.find((z) => z.id === n.phase),
    idx = Math.max(0, types.indexOf(n.type)),
    eligible = sortedNotes(x).filter((z) => z.id !== n.id && z.date <= n.date),
    isInitial = idx === 0,
    isFinal = idx === 4;
  const baseline = isInitial
    ? null
    : !isFinal && ph
      ? [...eligible]
          .reverse()
          .find((z) => z.phase === ph.id && z.type === types[2]) ||
        [...eligible].reverse().find((z) => z.phase === ph.id)
      : [...eligible].reverse().find((z) => z.type === types[0]);
  const meta = [
    ["Bệnh nhân", x.name],
    ["Mã hồ sơ", x.id],
    ["Ngày đánh giá", fmt(n.date)],
    ["Kỹ thuật viên", n.physio],
    ["Tình trạng", x.condition],
  ];
  if (ph && !isInitial && !isFinal)
    meta.push([
      "Giai đoạn",
      phaseLabel(ph) + " · " + phaseName(n.phaseName || ph.name),
    ]);
  if (timing(n.phaseSchedule)) meta.push(['Lịch dự kiến', timing(n.phaseSchedule)]);
  const blocks = [];
  const h = (t) => blocks.push({ kind: "heading", text: t });
  const para = (t) => {
    if (t !== undefined && t !== null && String(t).trim() !== "")
      blocks.push({ kind: "paragraph", text: String(t) });
  };
  const table = (headers, rows, widths) => {
    if (rows.length)
      blocks.push({
        kind: "table",
        headers,
        rows: rows.map((row) => row.map(valueText)),
        widths,
      });
  };
  const has = (v) => v !== undefined && v !== null && String(v).trim() !== "";
  h("S · Phản hồi bệnh nhân");
  para(n.feedback || "Chưa ghi nhận");
  if (has(n.history)) para(n.history);
  h(isInitial ? "O · Kết quả đánh giá" : "O · So sánh chỉ số");
  const key = (o) =>
    JSON.stringify([
      o.kind,
      String(o.name || "").trim(),
      o.side,
      String(o.unit || "").trim(),
    ]);
  const baseRows = baseline?.objective || [],
    endRows = n.objective || [];
  if (baseline) {
    para("Mốc so sánh: " + fmt(baseline.date) + " • " + (REPORT_VI[types.indexOf(baseline.type)] || baseline.type));
    const rows = [];
    if (has(n.pain) || has(baseline.pain))
      rows.push([
        "Pain NPRS (/10)",
        valueText(baseline.pain),
        valueText(n.pain),
      ]);
    for (const k of new Set([...baseRows, ...endRows].map(key))) {
      const [kind, name, side, unit] = JSON.parse(k);
      rows.push([
        [kind, name, side === "—" ? "" : side, unit && "(" + unit + ")"]
          .filter(Boolean)
          .join(" · "),
        baseRows.find((z) => key(z) === k)?.value,
        endRows.find((z) => key(z) === k)?.value,
      ]);
    }
    if (rows.length)
      table(
        ["Chỉ số", fmt(baseline.date), fmt(n.date)],
        rows,
        [0.56, 0.22, 0.22],
      );
    else para("Chưa ghi nhận chỉ số đo.");
  } else {
    const rows = [];
    if (has(n.pain)) rows.push(["Pain NPRS", "—", n.pain, "/10"]);
    endRows.forEach((o) =>
      rows.push([
        [o.kind, o.name].filter(Boolean).join(" · "),
        o.side,
        o.value,
        o.unit,
      ]),
    );
    if (rows.length)
      table(
        ["Chỉ số / Test", "Bên", "Kết quả", "Đơn vị"],
        rows,
        [0.47, 0.15, 0.23, 0.15],
      );
    else para("Chưa ghi nhận chỉ số đo.");
  }
  const conditions = [baseline,n].filter(Boolean).flatMap(visit =>
    (visit.objective||[]).filter(o=>o.context?.trim()).map(o=>[
      `${visit===baseline?'Mốc so sánh':'Lần này'} · ${fmt(visit.date)}`,
      [o.kind,o.name,o.side==='—'?'':o.side].filter(Boolean).join(' · '),o.context,
    ])
  );
  table(['Lần đánh giá','Mục đo / bên','Điều kiện đo'],conditions,[0.23,0.34,0.43]);
  h("A · Nhận định & mục tiêu");
  para(n.assessment || "Chưa ghi nhận");
  if (has(n.goals)) para("Mục tiêu / kết quả: " + n.goals);
  if (idx === 3) para("Kết quả giai đoạn: " + (n.phaseOutcome || "Chưa kết luận"));
  if (isInitial) {
    h("Lộ trình điều trị");
    const planned = (n.initialPlan || [])
      .map((id) => x.phases.find((z) => z.id === id))
      .filter(Boolean);
    if (planned.length)
      table(
        ["Giai đoạn", "Lịch dự kiến"],
        planned.map((z) => [phaseName(z.name), timing(n.initialSchedule?.find(s=>s.id===z.id)) || '—']),
        [0.4, 0.6],
      );
    else para("Chưa lưu lộ trình trong bản đánh giá này.");
  }
  if (idx === 3 && ph) {
    h("Tổng quan giai đoạn");
    const visits = eligible.filter(
      (z) => z.phase === ph.id && z.type === types[1],
    );
    para("Số buổi tái khám đã ghi nhận: " + visits.length);
    table(
      ["Chương trình", "Ngày theo dõi đã tạo", "Bài đã ghi hoàn thành"],
      ph.programs.map((pr) => {
        const days = Object.values(pr.tracking || {}).filter(
          (d) => d.date <= n.date,
        );
        return [
          pr.name,
          days.length,
          days.reduce(
            (sum, d) =>
              sum + d.ex.filter((e) => e.state === "Hoàn thành").length,
            0,
          ),
        ];
      }),
      [0.53, 0.23, 0.24],
    );
  }
  if (isFinal) {
    h("Tổng kết đợt điều trị");
    const ep = n.episodeSnapshot || [];
    const active = eligible.filter(
      (z) => x.phases.find((y) => y.id === z.phase)?.key !== "maintenance",
    );
    const visitCount = ep.length && ep.every(item=>Number.isSafeInteger(item.visits) && item.visits>=0)
      ? ep.reduce((total,item)=>total+item.visits,0)
      : active.filter((z) => z.type === types[1]).length;
    para("Số buổi tái khám đã ghi nhận trong đợt điều trị tích cực: " + visitCount);
    if (ep.length)
      table(
        ["Giai đoạn", "Trạng thái", "Kết quả"],
        ep.map((z) => [[phaseName(z.name),timing(z.schedule)].filter(Boolean).join(' · '), z.status, z.outcome]),
        [0.42, 0.28, 0.3],
      );
    if (has(n.disposition)) para("Hướng theo dõi: " + n.disposition);
  }
  if (has(n.intervention) || n.snapshots?.length || n.programIds?.length) {
    h("Can thiệp và bài tập");
    para(n.intervention);
    const snapshots = n.snapshots || [];
    snapshots.forEach((pr) => {
      para(pr.name + (pr.start ? " — áp dụng từ " + fmt(pr.start) : ""));
      const track = ph?.programs.find((z) => z.id === pr.id)?.tracking?.[
        n.date
      ];
      const rows = pr.ex.map((ex) => {
        const a = track?.ex.find((e) => e.id === ex.id);
        return [
          ex.name,
          [ex.set && ex.set + " sets", ex.rep && ex.rep, ex.load]
            .filter(Boolean)
            .join(" / "),
          ex.freq,
          a ? [a.actual, a.state].filter(Boolean).join(" · ") : "—",
          ex.note,
        ];
      });
      table(
        ["Bài tập", "Liều dự kiến", "Tần suất", "Thực tế ngày này", "Lưu ý"],
        rows,
        [0.28, 0.22, 0.15, 0.21, 0.14],
      );
      if (has(pr.notes)) para(pr.notes);
      if (has(track?.note)) para("Ghi chú theo dõi: " + track.note);
    });
    const missing = (n.programIds || []).filter(
      (id) => !snapshots.some((z) => z.id === id),
    );
    if (missing.length)
      para(
        "Chương trình đã chọn (bản ghi cũ, chưa có bản chụp bài tập): " +
          missing
            .map((id) => ph?.programs.find((z) => z.id === id)?.name || id)
            .join("; "),
      );
  }
  if (has(n.response)) {
    h("Đáp ứng sau điều trị");
    para(n.response);
  }
  h("P · Kế hoạch tiếp theo");
  para(n.plan || "Chưa ghi nhận");
  if (has(n.next)) para("Tái khám / đánh giá lại: " + n.next);
  return {
    isSample: isSamplePatient(x),
    title: REPORT_VI[idx],
    subtitle: REPORT_NAMES[idx],
    meta,
    blocks,
    physio: n.physio || "Kỹ thuật viên",
    date: n.date,
    filename:
      "Evolve_" +
      x.id +
      "_" +
      REPORT_NAMES[idx].replace(/[^a-zA-Z]+/g, "_") +
      "_" +
      n.date +
      ".pdf",
  };
}
