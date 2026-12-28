import { $, icon, modal, closeModal } from "./dom.js";
import {revealTheme} from './motion.js';
export function initTheme(repository) {
  const themes = {
    light: ["sun", "Sáng"],
    dark: ["moon", "Tối"],
    system: ["monitor", "Hệ thống"],
  };
  const systemTheme = matchMedia("(prefers-color-scheme:dark)");
  let theme = "system";
  try {
    theme = repository.readTheme() || "system";
  } catch {}
  function setTheme(value) {
    theme = Object.hasOwn(themes, value) ? value : "system";
    const dark = theme === "system" ? systemTheme.matches : theme === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try {
      repository.writeTheme(theme);
    } catch {}
  }
  function themePicker() {
    modal(
      `<h2>Giao diện</h2><div class="choices">${Object.entries(themes)
        .map(
          ([id, [symbol, title]]) =>
            `<button aria-pressed="${theme === id}" data-click="setTheme" data-arg="${id}">${icon(symbol, 23)}${title}</button>`,
        )
        .join("")}</div>`,
      "compact",
    );
  }
  systemTheme.onchange = () => setTheme(theme);
  setTheme(theme);
  return {
    themePicker,
    setTheme: (id) => {
      closeModal();
      // Store the choice immediately, even if the user reloads during the transition.
      try{repository.writeTheme(id)}catch{}
      revealTheme(()=>setTheme(id));
    },
  };
}
