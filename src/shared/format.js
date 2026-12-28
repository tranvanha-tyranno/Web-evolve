export const uid = () =>
    Math.random().toString(36).slice(2) + Date.now().toString(36),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    ),
  date = () =>
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }),
  fmt = (d) => (d ? esc(d).split("-").reverse().join("/") : "—");
