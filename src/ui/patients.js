import { $, icon, modal, closeModal, toast } from "./dom.js";
import { date, esc } from "../shared/format.js";
import { isSamplePatient } from "../domain/catalog.js";
import { download } from "./download.js";
const folded = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d")
    .trim();
export const patientName = (x) =>
  x.name.replace(/^Bệnh nhân giả định · /, "").replace(/ \(\d+ tuổi\)$/, "");
export const initials = (x) =>
  patientName(x)
    .split(/\s+/)
    .map((w) => w.charAt(0))
    .filter((_, i, a) => i === 0 || i === a.length - 1)
    .join("")
    .toUpperCase();
export function patientActions(app, render, repository, options = {}) {
  const backupButtons = `<div class="row"><button class="primary" data-click="backup">${icon('download')}Xuất JSON</button><button class="soft" data-click="chooseBackup">${icon('upload')}Nhập bản sao</button></div>`;
  function patientsDialog() {
    const syncNote = options.isServer
      ? "Dữ liệu đồng bộ trên máy chủ."
      : "Lưu cục bộ trên trình duyệt này.";
    modal(
      `<h2>Hồ sơ bệnh nhân</h2><div class="search">${icon("search")}<input id="search" type="search" autocomplete="off" aria-label="Tìm bệnh nhân" placeholder="Tìm tên, mã hoặc tình trạng" data-input="renderPatients"></div><div id="patients"></div><button class="primary wide" data-click="patientDialog">${icon("plus")}Tạo hồ sơ</button>
  <div class="backup"><h3>${icon("database-backup")} Sao lưu &amp; khôi phục</h3><p>${syncNote}</p>${backupButtons}</div>`,
      "drawer left",
    );
    renderPatients();
    $("#search").focus();
  }
  function renderPatients() {
    const q = folded($("#search").value);
    $("#patients").innerHTML =
      app.data.patients
        .filter((x) => folded(`${x.name} ${x.id} ${x.condition}`).includes(q))
        .map(
          (x) =>
            `<button class="person" aria-pressed="${x === app.patient}" data-click="selectPatient" data-arg="${x.id}"><span class="avatar">${esc(initials(x))}</span><span><strong>${esc(patientName(x))}${isSamplePatient(x) ? ' <em class="sample-pill">Mẫu</em>' : ""}</strong><small>${esc(x.id)}</small></span>${x === app.patient ? icon("check") : ""}</button>`,
        )
        .join("") || '<p class="empty">Không tìm thấy hồ sơ phù hợp.</p>';
  }
  function leaveEdit() {
    app.leaveEdit();
    render();
  }
  function patientDialog() {
    modal(`<h2>Tạo hồ sơ</h2><form>
      <div class="field"><label>Tên hiển thị</label><input name="name" required></div>
      <div class="grid2"><div class="field"><label>Mã hồ sơ</label><input name="code" required value="EV-${Date.now().toString().slice(-5)}"></div><div class="field"><label>Ngày bắt đầu</label><input type="date" name="start" value="${date()}"></div></div>
      <div class="field"><label>Tình trạng</label><input name="condition"></div>
      <div class="field"><label>Kỹ thuật viên</label><input name="therapist"></div>
      <div class="field"><label>Trạng thái</label><select name="status"><option>Đang điều trị</option><option>Tạm ngưng</option><option>Đã kết thúc</option></select></div>
      <div class="field"><label>Mục tiêu chức năng</label><textarea name="goals"></textarea></div><footer><button type="button" data-click="closeModal">Hủy</button><button class="primary">${icon('save')}Lưu hồ sơ</button></footer></form>`);
    $('#dialog form').onsubmit = (e) => {
      e.preventDefault();
      const a = Object.fromEntries(new FormData(e.target));
      try {
        app.savePatient(a, false);
        closeModal();
        render();
      } catch (error) {
        toast(error.message);
      }
    };
  }
  $("#import").onchange = async (e) => {
    try {
      const f = e.target.files[0];
      if (!f) return;
      const raw = JSON.parse(await f.text());
      if (!confirm("Thay toàn bộ dữ liệu hiện tại bằng bản sao đã chọn?"))
        return;
      const next = await repository.restore(raw);
      app.replace(next);
      closeModal();
      render();
      toast("Đã nhập bản sao");
    } catch (error) {
      toast(
        error?.status
          ? error.message
          : "Không thể nhập. Kiểm tra bản sao JSON và dung lượng trình duyệt.",
      );
    } finally {
      e.target.value = "";
    }
  };
  return {
    patientsDialog,
    renderPatients,
    leaveEdit,
    patientDialog,
    chooseBackup: () => $("#import").click(),
    backup: () =>
      download(
        new Blob([JSON.stringify(app.data, null, 2)], {
          type: "application/json",
        }),
        "evolve-backup-" + date() + ".json",
      ),
    selectPatient: (id) => {
      closeModal();
      app.selectPatient(id);
      render();
    },
  };
}
