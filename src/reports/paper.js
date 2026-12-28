// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
import { esc, fmt } from "../shared/format.js";
import { valueText, EVOLVE_FOOTER } from "./shared.js";
function renderTableBlock(b) {
  return (
    '<table class="report-grid"><colgroup>' +
    b.widths.map((v) => '<col style="width:' + v * 100 + '%">').join("") +
    "</colgroup><thead><tr>" +
    b.headers.map((t) => "<th>" + esc(t) + "</th>").join("") +
    "</tr></thead><tbody>" +
    b.rows
      .map(
        (r) =>
          "<tr>" + r.map((t) => "<td>" + esc(t) + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table>"
  );
}
export function renderPaper(m) {
  return (
    '<article class="patient-paper" id="patientPaper"><table class="print-structure"><thead><tr><td><div class="letterhead"><img src="evolve-logo.png" alt="Evolve logo"></div></td></tr></thead><tbody><tr><td><h1 class="report-title">' +
    esc(m.title) +
    '</h1><div class="report-subtitle">' +
    esc(m.subtitle) +
    '</div>' +
    (m.isSample
      ? '<span class="demo-stamp">HỒ SƠ MẪU THAM KHẢO · DEMO</span>'
      : "") +
    '<div class="patient-meta">' +
    m.meta
      .map(
        ([l, v]) =>
          "<div><strong>" +
          esc(l) +
          "</strong><span>" +
          esc(valueText(v)) +
          "</span></div>",
      )
      .join("") +
    '</div><div class="report-body">' +
    m.blocks
      .map((b) =>
        b.kind === "heading"
          ? "<h2>" + esc(b.text) + "</h2>"
          : b.kind === "paragraph"
            ? "<p>" + esc(b.text) + "</p>"
            : b.kind === "pagebreak"
              ? '<div class="dossier-pagebreak"></div>'
              : renderTableBlock(b),
      )
      .join("") +
    '</div><div class="report-signature"><div><strong>Physiotherapist / Kỹ thuật viên</strong><div class="sigline"></div>' +
    esc(m.physio) +
    "<br>" +
    fmt(m.date) +
    '</div></div></td></tr></tbody><tfoot><tr><td><div class="footer-gap"></div><div class="clinic-footer">' +
    EVOLVE_FOOTER.map(
      (col) => "<div>" + col.map(esc).join("<br>") + "</div>",
    ).join("") +
    "</div></td></tr></tfoot></table></article>"
  );
}
