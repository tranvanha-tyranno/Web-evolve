import { caseReportModel } from "../reports/case.js";
import { reportModel } from "../reports/note.js";
import { renderPaper } from "../reports/paper.js";
import { createPdf } from "../reports/pdf.js";
import { download } from "./download.js";
import { $, toast, closeModal, icon } from "./dom.js";

export function createReports(app, render) {
  let origin = ["overview"];
  function open(id) {
    closeModal();
    if (app.tab === 'edit') app.leaveEdit();
    if (app.tab !== "report")
      origin = [app.tab, app.sub, app.currentPhase()?.id];
    app.showReport(id);
    render();
  }
  function show() {
    const note = app.patient.notes.find((n) => n.id === app.reportId);
    const model = note
      ? reportModel(app.patient, note)
      : caseReportModel(app.patient);
    $("#report-preview").innerHTML =
      `<div class="report-shell"><div class="report-actions noprint">
    <button id="returnFromReport">${icon("arrow-left")}Quay lại hồ sơ</button>
   <div class="row"><button id="printReport">In / lưu PDF văn bản</button><button id="downloadPdf" class="primary">${icon("download")}${note ? "Tải PDF" : "Tải toàn bộ PDF"}</button></div></div>
    ${renderPaper(model)}</div>`;
    $("#returnFromReport").onclick = () => {
      app.enter(...origin);
      render();
    };
    $("#printReport").onclick = async () => {
      const image = $("#patientPaper img");
      await image.decode().catch(() => {});
      if (!image.isConnected) return;
      const title = document.title;
      document.title = model.filename.replace(/\.pdf$/, "");
      try {
        window.print();
      } finally {
        document.title = title;
      }
    };
    $("#downloadPdf").onclick = async ({ currentTarget: button }) => {
      const label = button.innerHTML;
      button.disabled = true;
      button.textContent = "Đang tạo PDF…";
      try {
        const { file, count } = await createPdf(model);
        download(file, model.filename.replace(/[^a-zA-Z0-9_.-]/g, "_"));
        toast(`Đã tạo PDF (${count} trang).`);
      } catch (error) {
        console.error(error);
        toast("Không tạo được PDF. Hãy dùng In / Lưu PDF.");
      } finally {
        button.disabled = false;
        button.innerHTML = label;
      }
    };
  }
  return {
    render: show,
    actions: { showReport: open, showCaseReport: () => open(null) },
  };
}
