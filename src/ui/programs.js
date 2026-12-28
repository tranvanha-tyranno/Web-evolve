import { date, fmt, esc, uid } from "../shared/format.js";
import { $, modal, toast, labelFields, closeModal } from "./dom.js";
import { duplicateProgram } from "../domain/programs.js";
export function renderPrograms({ currentPhase }) {
  let ph = currentPhase();
  $("#view").innerHTML =
    `<div class="sectionhead"><h2>Bài tập</h2><button class="primary" data-click="programDialog">＋ Chương trình</button></div>` +
    (ph.programs
      .map(
        (pr) =>
          '<div class="card"><div class="sectionhead"><div><h2>' +
          esc(pr.name) +
          "</h2><p>Áp dụng từ " +
          fmt(pr.start) +
          " · " +
          esc(pr.notes) +
          `</p></div><div class="row"><button class="small soft" data-click="programDialog" data-arg="${pr.id}">Sửa</button><button class="small" data-click="duplicateProgram" data-arg="${pr.id}">Nhân bản</button><button class="soft small" data-click="enter" data-arg="phase" data-second="tracking">Theo dõi ngay</button></div></div><div class="tablewrap"><table><thead><tr><th>Bài tập</th><th>Hiệp</th><th>Lần / thời gian</th><th>Tải</th><th>Tần suất</th><th>Lưu ý</th></tr></thead><tbody>` +
          pr.ex
            .map(
              (e) =>
                "<tr>" +
                ["name", "set", "rep", "load", "freq", "note"]
                  .map((k) => "<td>" + esc(e[k] || "—") + "</td>")
                  .join("") +
                "</tr>",
            )
            .join("") +
          "</tbody></table></div></div>",
      )
      .join("") ||
      '<div class="empty">Chưa có chương trình.</div>');
}

export function programActions(app, render) {
  const { save } = app;
  let pd;
  function programDialog(id) {
    const ph = app.currentPhase();
    const x = ph.programs.find((x) => x.id === id);
    pd = x
      ? JSON.parse(JSON.stringify(x))
      : { id: uid(), name: "", start: date(), notes: "", ex: [], tracking: {} };
    modal(
      "<h2>" +
        (id ? "Chỉnh sửa chương trình" : "Thêm chương trình") +
        "</h2><small>" +
        esc(ph.name) +
        '</small><form id="programform"><div class="field"><label>Tên chương trình</label><input required value="' +
        esc(pd.name) +
        '" data-input="programField" data-arg="name"></div><div class="field"><label>Ngày bắt đầu áp dụng</label><input type="date" value="' +
        esc(pd.start) +
        '" data-input="programField" data-arg="start"></div><div class="field"><label>Ghi chú chương trình</label><textarea data-input="programField" data-arg="notes">' +
        esc(pd.notes) +
        '</textarea></div><div id="exlist"></div><button type="button" data-click="addExercise">＋ Bài tập</button><footer><button type="button" data-click="closeModal">Hủy</button><button class="primary">Lưu chương trình</button></footer></form>',
    );
    renderExercise();
    $("#programform").onsubmit = (e) => {
      e.preventDefault();
      if (pd.ex.some((z) => !z.name.trim())) {
        toast("Nhập tên đầy đủ cho từng bài tập.");
        return;
      }
      if (id) {
        ph.programs[ph.programs.findIndex((z) => z.id === id)] = pd;
      } else ph.programs.push(pd);
      save();
      closeModal();
      render();
    };
  }
  function addExercise() {
    pd.ex.push({
      id: uid(),
      name: "",
      set: "",
      rep: "",
      load: "",
      freq: "",
      note: "",
    });
    renderExercise();
  }
  function renderExercise() {
    $("#exlist").innerHTML = pd.ex
      .map(
        (e, i) =>
          '<div class="programbox"><div class="sectionhead"><h3>Bài tập ' +
          (i + 1) +
          `</h3><button type="button" class="small danger" data-click="removeExercise" data-arg="${i}">Xóa</button></div>` +
          [
            ["name", "Tên bài tập"],
            ["set", "Số hiệp"],
            ["rep", "Số lần / thời gian"],
            ["load", "Mức kháng lực"],
            ["freq", "Tần suất"],
            ["note", "Lưu ý"],
          ]
            .map(
              ([k, l]) =>
                '<div class="field"><label>' +
                l +
                '</label><input value="' +
                esc(e[k]) +
                `" data-input="exercise" data-arg="${i}" data-second="${k}"></div>`,
            )
            .join("") +
          "</div>",
      )
      .join("");
    labelFields($("#exlist"));
  }

  return {
    programDialog,
    addExercise,
    removeExercise(i) {
      pd.ex.splice(i, 1);
      renderExercise();
    },
    exercise(i, key, el) {
      pd.ex[i][key] = el.value;
    },
    programField(key, el) {
      pd[key] = el.value;
    },
    duplicateProgram(id) {
      duplicateProgram(app.currentPhase(), id);
      save();
      render();
    },
  };
}
