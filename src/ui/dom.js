import { uid } from "../shared/format.js";
export const $ = (selector) => document.querySelector(selector);
let timer;
export const icon = (name, size = 18) =>
  `<svg class="icon" width="${size}" height="${size}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
export function closeModal() {
  $("#dialog").close();
}
export function toast(msg) {
  const el = $("#toast");
  clearTimeout(timer);
  el.textContent = msg;
  el.hidden = false;
  ($("#dialog").open ? $("#dialog") : document.body).append(el);
  timer = setTimeout(() => (el.hidden = true), 3200);
}
export function labelFields(root) {
  root.querySelectorAll(".field > label:not([for])").forEach((l) => {
    const c = l.nextElementSibling;
    if (c?.matches("input,select,textarea")) {
      c.id ||= "field-" + uid();
      l.htmlFor = c.id;
    }
  });
}
export const dialog = $("#dialog");
dialog.addEventListener("close", () => {
  if (dialog.contains($("#toast"))) document.body.append($("#toast"));
});
dialog.onclick = (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      closeModal();
  }
};
export function modal(html, kind = "") {
  if (dialog.contains($("#toast"))) document.body.append($("#toast"));
  dialog.className = kind;
  dialog.innerHTML =
    `<button class="bare close" aria-label="Đóng" data-click="closeModal">${icon("x", 20)}</button>` +
    html;
  const heading = dialog.querySelector("h2");
  if (heading) {
    heading.id = "dialog-title";
    dialog.setAttribute("aria-labelledby", heading.id);
  }
  labelFields(dialog);
  dialog.showModal();
  dialog.scrollTop = 0;
}
