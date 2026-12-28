import { types } from "../domain/catalog.js";
import { date, fmt, esc } from "../shared/format.js";
function compareTable(base, end) {
  const keys = [
    ...new Set(
      [...(base?.objective || []), ...(end?.objective || [])].map((o) =>
        JSON.stringify([o.kind, o.name.trim(), o.side, o.unit.trim()]),
      ),
    ),
  ];
  return (
    '<div class="tablewrap"><table><thead><tr><th>Chỉ số</th><th>' +
    fmt(base?.date) +
    "</th><th>" +
    fmt(end?.date) +
    "</th></tr></thead><tbody><tr><td>Pain NPRS</td><td>" +
    esc(base?.pain ?? "—") +
    "</td><td>" +
    esc(end?.pain ?? "—") +
    "</td></tr>" +
    keys
      .map((k) => {
        const [kind, name, side, unit] = JSON.parse(k),
          m = (o) =>
            o.kind === kind &&
            o.name.trim() === name &&
            o.side === side &&
            o.unit.trim() === unit;
        return (
          "<tr><td>" +
          esc(
            kind + " · " + name + " " + (side === "—" ? "" : side) + " " + unit,
          ) +
          "</td><td>" +
          esc(base?.objective.find(m)?.value || "—") +
          "</td><td>" +
          esc(end?.objective.find(m)?.value || "—") +
          "</td></tr>"
        );
      })
      .join("") +
    "</tbody></table></div>"
  );
}
export function phaseCompare({ notes, draft: end, currentPhase }) {
  const ph = currentPhase();
  const ns = notes().filter(
      (n) =>
        n.phase === ph.id &&
        n.id !== end?.id &&
        n.date <= (end?.date || date()),
    ),
    base = [...ns].reverse().find((n) => n.type === types[2]) || ns.at(-1);
  return (
    '<div class="phase-report-summary"><h3>So sánh với đầu giai đoạn</h3>' +
    compareTable(base, end) +
    "</div>"
  );
}
export function episodeSummary({ patient: x, notes, phases }) {
  const ns = notes(),
    phs = phases().filter((z) => z.key !== "maintenance");
  return (
    '<div class="phase-report-summary"><h3>Toàn bộ đợt điều trị</h3><div class="summary-grid"><div class="summary-stat"><strong>' +
    ns.filter(
      (n) =>
        n.type === types[1] &&
        x.phases.find((z) => z.id === n.phase)?.key !== "maintenance",
    ).length +
    '</strong><small>Buổi tái khám</small></div><div class="summary-stat"><strong>' +
    phs.filter((z) => z.status === "Hoàn thành").length +
    "/" +
    x.plan.length +
    '</strong><small>Giai đoạn hoàn thành</small></div><div class="summary-stat"><strong>' +
    esc(ns.find((n) => n.pain !== null && n.pain !== "")?.pain ?? "—") +
    "/10</strong><small>Điểm đau gần nhất</small></div></div><table><thead><tr><th>Giai đoạn</th><th>Trạng thái</th><th>Kết quả</th></tr></thead><tbody>" +
    phs
      .map(
        (ph) =>
          "<tr><td>" +
          esc(ph.name) +
          "</td><td>" +
          esc(ph.status) +
          "</td><td>" +
          esc(
            ns.find((n) => n.phase === ph.id && n.type === types[3])
              ?.phaseOutcome || "—",
          ) +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
