// Adapted from Evolve Clinical Notes, https://evolve-clinical-notes.dappledgiant256.chatgpt.site/
import { fmt } from "../shared/format.js";
import { valueText, EVOLVE_FOOTER } from "./shared.js";
import logoUrl from "../../evolve-logo.png";
// Native browser canvas PDF: create paginated A4 JPEG pages entirely on device.
// The alternative print button preserves selectable text via the browser print engine.
function canvasPages(model, logo) {
  const W = 1240,
    H = 1754,
    M = 88,
    R = W - M,
    CW = W - 2 * M,
    TOP = 151,
    BOTTOM = 1560;
  let pages = [],
    canvas,
    ctx,
    y;
  const colors = {
    ink: "#20362f",
    muted: "#62776d",
    green: "#0b746a",
    line: "#d1e1d7",
    pale: "#e7f2ee",
    paper: "#fff",
  };
  const font = (size = 22, bold = false) => {
    ctx.font = (bold ? "700 " : "400 ") + size + "px Arial, sans-serif";
    ctx.textBaseline = "top";
  };
  function textAt(
    t,
    x,
    yy,
    size = 22,
    bold = false,
    color = colors.ink,
    align = "left",
  ) {
    font(size, bold);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(String(t), x, yy);
    ctx.textAlign = "left";
  }
  function wrap(t, max, size = 22, bold = false) {
    font(size, bold);
    const result = [];
    String(t ?? "")
      .split(/\r?\n/)
      .forEach((line) => {
        if (!line) {
          result.push("");
          return;
        }
        let acc = "";
        for (let word of line.split(/\s+/)) {
          if (ctx.measureText(word).width > max) {
            if (acc) {
              result.push(acc);
              acc = "";
            }
            let frag = "";
            for (const ch of word) {
              if (frag && ctx.measureText(frag + ch).width > max) {
                result.push(frag);
                frag = "";
              }
              frag += ch;
            }
            acc = frag;
            continue;
          }
          const candidate = acc ? acc + " " + word : word;
          if (acc && ctx.measureText(candidate).width > max) {
            result.push(acc);
            acc = word;
          } else acc = candidate;
        }
        result.push(acc);
      });
    return result;
  }
  function createPage() {
    canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(logo, M, 68, 46, 65);
    if (model.isSample)
      textAt("HỒ SƠ MẪU · DEMO", R, 91, 17, true, "#8c5c2a", "right");
    pages.push(canvas);
    y = TOP;
  }
  function newPage() {
    createPage();
  }
  function ensure(h) {
    if (y + h > BOTTOM) newPage();
  }
  function paragraph(t, size = 22, color = colors.ink) {
    const ls = wrap(t, CW, size),
      lh = Math.round(size * 1.42);
    for (const l of ls) {
      ensure(lh);
      textAt(l, M, y, size, false, color);
      y += lh;
    }
    y += 10;
  }
  function heading(t) {
    const ls = wrap(t, CW, 25, true),
      hh = ls.length * 33 + 14;
    ensure(hh + 34);
    y += 7;
    for (const l of ls) {
      textAt(l, M, y, 25, true, colors.green);
      y += 33;
    }
    ctx.strokeStyle = colors.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(M, y);
    ctx.lineTo(R, y);
    ctx.stroke();
    y += 10;
  }
  function grid(b) {
    const widths = b.widths.map((v) => v * CW),
      line = 25,
      pad = 8,
      size = 19;
    function makeLines(row, bold) {
      return row.map((v, i) => wrap(v, widths[i] - 2 * pad, size, bold));
    }
    function rowPart(ls, header = false, offset = 0, maxLines = Infinity) {
      const count = Math.min(
          Math.max(...ls.map((z) => z.length)) - offset,
          maxLines,
        ),
        height = count * line + 2 * pad;
      let x = M;
      for (let i = 0; i < ls.length; i++) {
        ctx.fillStyle = header ? colors.pale : "#fff";
        ctx.fillRect(x, y, widths[i], height);
        ctx.strokeStyle = colors.line;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x, y, widths[i], height);
        ls[i]
          .slice(offset, offset + count)
          .forEach((l, j) =>
            textAt(
              l,
              x + pad,
              y + pad + j * line,
              size,
              header,
              header ? colors.green : colors.ink,
            ),
          );
        x += widths[i];
      }
      y += height;
      return count;
    }
    const hl = makeLines(b.headers, true),
      headerHeight = Math.max(...hl.map((z) => z.length)) * line + 2 * pad;
    ensure(headerHeight + line + 2 * pad);
    rowPart(hl, true);
    for (const row of b.rows) {
      const ls = makeLines(row, false),
        total = Math.max(...ls.map((z) => z.length));
      let offset = 0;
      while (offset < total) {
        let avail = Math.floor((BOTTOM - y - 2 * pad) / line);
        if (
          avail < 1 ||
          (offset === 0 &&
            total <=
              Math.floor((BOTTOM - TOP - headerHeight - 2 * pad) / line) &&
            total > avail)
        ) {
          newPage();
          rowPart(hl, true);
          avail = Math.floor((BOTTOM - y - 2 * pad) / line);
        }
        offset += rowPart(ls, false, offset, avail);
        if (offset < total) {
          newPage();
          rowPart(hl, true);
        }
      }
    }
    y += 14;
  }
  createPage();
  for (const l of wrap(model.title, CW, 42, true)) {
    textAt(l, M, y, 42, true, "#154b44");
    y += 51;
  }
  paragraph(model.subtitle, 23, colors.muted);
  if (model.isSample) {
    textAt("HỒ SƠ MẪU THAM KHẢO · DEMO", M, y, 17, true, "#8c5c2a");
    y += 38;
  } else {
    y += 12;
  }
  // Two-column report metadata, boxes grow with content.
  for (let i = 0; i < model.meta.length; i += 3) {
    const cols = model.meta.slice(i, i + 3),
      cell = (CW - 20) / 3;
    const rows = cols.map(([l, v]) => [
      l,
      wrap(valueText(v), cell - 24, 22, true),
    ]);
    const h = Math.max(...rows.map((z) => z[1].length)) * 29 + 49;
    ensure(h);
    rows.forEach(([label, ls], j) => {
      let x = M + j * (cell + 10);
      ctx.fillStyle = "#f5f9f6";
      ctx.fillRect(x, y, cell, h - 5);
      textAt(label, x + 13, y + 12, 17, true, colors.muted);
      ls.forEach((l, k) => textAt(l, x + 13, y + 32 + k * 29, 22, true));
    });
    y += h;
  }
  y += 15;
  for (const b of model.blocks) {
    if (b.kind === "pagebreak") {
      if (y > TOP + 900) newPage();
      else y += 22;
    } else if (b.kind === "heading") heading(b.text);
    else if (b.kind === "paragraph") paragraph(b.text);
    else grid(b);
  }
  ensure(140);
  textAt(
    "Physiotherapist / Kỹ thuật viên",
    R - 8,
    y + 4,
    19,
    true,
    colors.ink,
    "right",
  );
  ctx.strokeStyle = "#889c90";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(R - 330, y + 60);
  ctx.lineTo(R, y + 60);
  ctx.stroke();
  const sig = wrap(model.physio, 330, 19);
  sig
    .slice(0, 3)
    .forEach((l, i) =>
      textAt(l, R - 8, y + 68 + i * 25, 19, false, colors.ink, "right"),
    );
  textAt(
    fmt(model.date),
    R - 8,
    y + 68 + Math.min(sig.length, 3) * 25,
    17,
    false,
    colors.muted,
    "right",
  );
  pages.forEach((pg, i) => {
    ctx = pg.getContext("2d");
    ctx.strokeStyle = "#999";
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(M, 1594);
    ctx.lineTo(R, 1594);
    ctx.stroke();
    EVOLVE_FOOTER[0].forEach((l, j) =>
      textAt(l, M, 1608 + j * 23, 17, false, "#263b36"),
    );
    EVOLVE_FOOTER[1].forEach((l, j) =>
      textAt(l, R, 1608 + j * 23, 17, false, "#263b36", "right"),
    );
    textAt(
      i + 1 + " / " + pages.length,
      R,
      1710,
      15,
      false,
      "#63776e",
      "right",
    );
  });
  return pages;
}
function jpegBytes(canvas) {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      async (b) => {
        if (!b) {
          reject(Error("Không thể tạo trang PDF"));
          return;
        }
        resolve(new Uint8Array(await b.arrayBuffer()));
      },
      "image/jpeg",
      0.94,
    ),
  );
}
function makePDF(images) {
  const enc = new TextEncoder(),
    chunks = [],
    offsets = [0];
  let length = 0;
  const add = (v) => {
    const a = typeof v === "string" ? enc.encode(v) : v;
    chunks.push(a);
    length += a.length;
  };
  const obj = (num, parts) => {
    offsets[num] = length;
    add(num + " 0 obj\n");
    parts.forEach(add);
    add("\nendobj\n");
  };
  add("%PDF-1.4\n%âãÏÓ\n");
  obj(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
  obj(2, [
    "<< /Type /Pages /Count " +
      images.length +
      " /Kids [ " +
      images.map((_, i) => 3 + 3 * i + " 0 R").join(" ") +
      " ] >>",
  ]);
  images.forEach((im, i) => {
    const num = 3 + 3 * i;
    obj(num, [
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 " +
        (num + 1) +
        " 0 R >> >> /Contents " +
        (num + 2) +
        " 0 R >>",
    ]);
    obj(num + 1, [
      "<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        im.length +
        " >>\nstream\n",
      im,
      "\nendstream",
    ]);
    const stream = "q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n";
    obj(num + 2, [
      "<< /Length " +
        enc.encode(stream).length +
        " >>\nstream\n" +
        stream +
        "endstream",
    ]);
  });
  const xref = length;
  add("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  for (let i = 1; i < offsets.length; i++)
    add(String(offsets[i]).padStart(10, "0") + " 00000 n \n");
  add(
    "trailer\n<< /Size " +
      offsets.length +
      " /Root 1 0 R >>\nstartxref\n" +
      xref +
      "\n%%EOF\n",
  );
  return new Blob(chunks, { type: "application/pdf" });
}
export async function createPdf(model) {
  const logo = new Image();
  logo.src = logoUrl;
  await logo.decode();
  const pages = canvasPages(model, logo);
  const images = [];
  for (const page of pages) images.push(await jpegBytes(page));
  return { file: makePDF(images), count: pages.length };
}
