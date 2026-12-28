import { types } from "../domain/catalog.js";
import { $, icon, modal } from "./dom.js";
import { esc, fmt } from "../shared/format.js";
const noteTitles = [
  "Phiếu khám ban đầu",
  "Ghi chú tái khám",
  "Đánh giá giai đoạn",
  "Báo cáo cuối giai đoạn",
  "Báo cáo kết thúc điều trị",
];
export function titleFor(n) {
  return noteTitles[types.indexOf(n.type)] || n.type;
}
export function savedPicker({ scopedNotes }) {
  modal(`<h2>Ghi chú đã lưu</h2>${historyList(scopedNotes())}`);
}
function historyList(ns) {
  return (
    ns
      .map(
        (n) =>
          `<article class="record"><div><small>${fmt(n.date)} · ${esc(n.physio)} ${Number.isInteger(n.pain) ? `· NPRS ${n.pain}/10` : ""}</small><h3>${esc(titleFor(n))}</h3><p>${esc(n.feedback || n.assessment || n.phaseName)}</p></div><div class="row"><button class="soft" data-click="editNote" data-arg="${n.id}">${icon("pencil-line")}Mở</button><button class="pdf" data-click="showReport" data-arg="${n.id}">${icon("file-text")}PDF</button></div></article>`,
      )
      .join("") || '<div class="empty">Không có ghi chú.</div>'
  );
}
export function renderHistory({ notes }, id) {
  const ns = notes().filter((n) => !id || n.phase === id);
  $("#view").innerHTML =
    `<div class="card"><div class="sectionhead"><h2>${id ? "Lịch sử giai đoạn" : "Lịch sử điều trị"} (${ns.length})</h2><select aria-label="Lọc ghi chú" id="filter"><option value="">Tất cả loại ghi chú</option>${types.map((t, i) => `<option value="${t}">${noteTitles[i]}</option>`).join("")}</select></div><div id="notelist">${historyList(ns)}</div></div>`;
  $("#filter").onchange = (e) =>
    ($("#notelist").innerHTML = historyList(
      ns.filter((n) => !e.target.value || n.type === e.target.value),
    ));
}
