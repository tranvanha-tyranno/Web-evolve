import { types, PHASES, phaseOf, phaseName } from "../domain/catalog.js";
import { esc, fmt } from "../shared/format.js";
import { $, icon, modal, dialog, closeModal, toast } from "./dom.js";
import { actualVisits, snapshot, visits } from '../domain/schedule.js';
export function renderPhase({ currentPhase, phases, sub }) {
  const ph = currentPhase();
  if (!ph) {
    $("#view").innerHTML =
      '<button data-click="openPlan">Chọn lộ trình</button>';
    return;
  }
  const nav = ["programs", "tracking"].includes(sub)
    ? []
    : [
        ["follow", "Tái khám"],
        ["assess", "Đánh giá"],
        ["end", "Báo cáo"],
        ["history", "Lịch sử giai đoạn"],
      ];
  $("#content").innerHTML =
    `<div class="phasebar card"><div class="sectionhead"><div class="row"><select id="stage" aria-label="Chọn giai đoạn" data-change="selectPhase">${phases()
      .map(
        (z) =>
          `<option value="${z.id}" ${z === ph ? "selected" : ""}>${phaseOf(z) >= 0 ? `${phaseOf(z) + 1}. ` : ""}${esc(phaseName(z.name))}</option>`,
      )
      .join(
        "",
      )}</select><span class="status">${esc(ph.status)}</span></div><div class="row"><button data-click="phaseSettings" aria-label="Mục tiêu / trạng thái">${icon("settings-2")}<span>Mục tiêu / trạng thái</span></button><button data-click="openPlan">${icon("route")}Lộ trình</button>${ph.status !== "Đang thực hiện" ? `<button data-click="activatePhase">${ph.status === "Hoàn thành" ? "Mở lại" : "Bắt đầu giai đoạn"}</button>` : ""}</div></div>
    ${nav.length ? `<nav class="phase-nav" aria-label="Giai đoạn điều trị">${nav.map(([k, name]) => `<button aria-label="${name}" aria-current="${sub === k ? "page" : "false"}" data-click="enter" data-arg="phase" data-second="${k}">${k === "history" ? "Lịch sử<span>giai đoạn</span>" : name}</button>`).join("")}</nav>` : ""}</div><div id="view"></div>`;
}
export function phaseActions(app, render) {
  const { currentPhase, scopedNotes } = app;
  function readSchedule(row) {
    const {id} = row.dataset;
    const read = key => row.querySelector(`[name="${key}"]`).value;
    return {id,frequency:read('frequency') ? Number(read('frequency')) : '',start:read('start'),end:read('end')};
  }
  function scheduleStats(row) {
    const count = visits(readSchedule(row));
    for (const el of row.querySelectorAll('input[type=date]')) {
      el.nextElementSibling.textContent = el.value ? fmt(el.value) : 'dd/mm/yyyy';
    }
    row.querySelector('output').textContent = count == null ? 'Chưa đủ thông tin để tính số buổi' : `${count} buổi dự kiến`;
  }
  function openPlan() {
    modal(`<h2>Lộ trình phục hồi</h2><p class="muted plan-intro">Đặt lịch dự kiến cho từng giai đoạn. Trạng thái chỉ thay đổi khi bạn xác nhận.</p><form id="schedule-form"><div class="field"><label for="plan-count">Chọn nhanh số giai đoạn</label><select id="plan-count" data-change="planCount"><option value="">Tùy chỉnh</option>${PHASES.map((_, i) => `<option value="${i + 1}">${i + 1} giai đoạn đầu</option>`).join("")}</select></div>
  <div class="plan-list">${PHASES.map(([k, name], i) => {
    const ph = app.patient.phases.find((q) => q.key === k);
    const title = phaseName(name), q = snapshot(ph);
    const field = (key,label,type,attr='') => {
      const input = `<input aria-label="${esc(title)} · ${label}" type="${type}" name="${key}" value="${esc(q[key])}" ${attr}>`;
      return `<label>${label}${type==='date'?`<span class="schedule-day">${input}<span aria-hidden="true"></span></span>`:input}</label>`;
    };
    return `<div class="plan-step" data-id="${esc(ph.id)}"><label class="plan-toggle"><input type="checkbox" value="${esc(ph.id)}" data-change="choosePlan"><span>${i + 1}. ${esc(title)}<small>${esc(ph.status)}</small></span></label><div class="schedule-fields">${field('frequency','Buổi/tuần','number','min="1" max="21" step="1"')}${field('start','Từ ngày','date')}${field('end','Đến ngày','date')}<small><output></output> · ${actualVisits(app.patient,ph)} buổi đã ghi</small></div></div>`;
  }).join("")}</div>
  <p class="muted">Danh sách giai đoạn tự lưu. Bấm Xong để lưu ngày và tần suất.</p><p id="schedule-error" role="alert" hidden></p><footer><button type="button" data-click="enableMaintenance">${icon("plus")} ${app.patient.maintenanceEnabled ? "Mở" : "Thêm"} duy trì</button><button class="primary" type="submit">Xong</button></footer></form>`, 'plan-dialog');
    syncPlan();
    const form = $('#schedule-form');
    const error = $('#schedule-error');
    form.oninput = e => {
      const row = e.target.closest('.plan-step');
      if (row) scheduleStats(row);
      error.hidden = true;
    };
    function saveSchedule() {
      if (!form.reportValidity()) return false;
      const rows = [...form.querySelectorAll('.plan-step:has(input:checked)')];
      const schedules = rows.map(readSchedule);
      const invalid = schedules.findIndex(q=>q.start && q.end && q.end < q.start);
      if (invalid >= 0) {
        error.textContent = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
        error.hidden = false;
        rows[invalid].querySelector('[name=end]').focus();
        return false;
      }
      return app.updateSchedules(schedules);
    }
    form.onsubmit = e => {
      e.preventDefault();
      if (!saveSchedule()) return;
      closeModal();
      render();
    };
    form.querySelector('[data-click=enableMaintenance]').addEventListener('click', e => {
      if (!saveSchedule()) e.stopPropagation();
    });
  }
  function syncPlan() {
    for (const row of dialog.querySelectorAll('.plan-step')) {
      const checked = app.patient.plan.includes(row.dataset.id);
      row.querySelector('[type=checkbox]').checked = checked;
      row.querySelector('.schedule-fields').hidden = !checked;
      for (const el of row.querySelectorAll('.schedule-fields input')) el.disabled = !checked;
      scheduleStats(row);
    }
    $("#plan-count").value = "";
  }
  function phaseSettings() {
    const ph = currentPhase();
    modal(
      "<h2>" +
        esc(phaseName(ph.name)) +
        '</h2><form id="phaseform"><div class="field"><label>Mục tiêu / tiêu chí chuyển giai đoạn</label><textarea name="goal">' +
        esc(ph.goal) +
        '</textarea></div><div class="field"><label>Trạng thái</label><select name="status">' +
        ["Dự kiến", "Đang thực hiện", "Hoàn thành", "Tạm ngưng"]
          .map(
            (s) =>
              "<option " +
              (ph.status === s ? "selected" : "") +
              ">" +
              s +
              "</option>",
          )
          .join("") +
        '</select></div><footer><button type="button" data-click="closeModal">Hủy</button><button class="primary">Lưu</button></footer></form>',
    );
    $("#phaseform").onsubmit = (e) => {
      e.preventDefault();
      const a = Object.fromEntries(new FormData(e.target));
      try {
        app.updatePhase(a);
        closeModal();
        render();
      } catch (error) {
        toast(error.message);
      }
    };
  }
  function activatePhase() {
    const ph = currentPhase();
    if (ph.status === "Hoàn thành" && !confirm("Mở lại phase đã hoàn thành?"))
      return;
    const a = app.patient.phases.find(
      (z) => z.id !== ph.id && z.status === "Đang thực hiện",
    );
    if (a && !confirm("Tạm ngưng " + a.name + " và kích hoạt " + ph.name + "?"))
      return;
    app.updatePhase({ goal: ph.goal, status: "Đang thực hiện" });
    render();
  }
  function applyPlan(ids) {
    const ok = app.updatePlan(ids);
    render();
    syncPlan();
    if (!ok) toast("Giữ ít nhất một giai đoạn và các giai đoạn đã có dữ liệu.");
  }
  function completePhase() {
    const ph = currentPhase();
    const last = scopedNotes(types[3], ph.id)[0];
    if (!last || !last.phaseOutcome || last.phaseOutcome === "Chưa kết luận") {
      toast("Chọn kết quả phase và lưu báo cáo trước khi hoàn thành.");
      return;
    }
    if (ph.status === "Hoàn thành") {
      toast("Phase đã hoàn thành");
      return;
    }
    if (
      !confirm(
        "Đánh dấu " +
          ph.name +
          " đã hoàn thành? Phase tiếp theo không tự kích hoạt.",
      )
    )
      return;
    app.updatePhase({ goal: ph.goal, status: "Hoàn thành" });
    render();
    toast("Đã hoàn thành giai đoạn");
  }
  function finishEpisode() {
    const n = scopedNotes(types[4])[0];
    if (!n) return;
    if (
      !confirm(
        "Xác nhận kết thúc đợt điều trị tích cực? Các phase chưa hoàn thành vẫn giữ nguyên lịch sử.",
      )
    )
      return;
    app.finishEpisode();
    render();
    toast("Đã cập nhật trạng thái đợt điều trị");
  }
  return {
    openPlan,
    activatePhase,
    phaseSettings,
    completePhase,
    finishEpisode,
    planCount(el) {
      if (el.value)
        applyPlan(
          PHASES.slice(0, Number(el.value)).map(
            ([k]) => app.patient.phases.find((ph) => ph.key === k).id,
          ),
        );
    },
    choosePlan(el) {
      const ids = app.patient.plan;
      applyPlan(
        el.checked ? [...ids, el.value] : ids.filter((id) => id !== el.value),
      );
    },
    enableMaintenance() {
      closeModal();
      app.enableMaintenance();
      render();
      toast("Đã mở giai đoạn duy trì.");
    },
    selectPhase(el) {
      app.enter("phase", app.sub, el.value);
      render();
    },
  };
}
