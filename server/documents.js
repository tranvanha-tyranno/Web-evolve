import { randomUUID } from "node:crypto";
import { categories, areas, maxFileSize, formats } from "../src/shared/documents.js";

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

export async function readDocument(req) {
  const type = req.headers["content-type"] || "";
  if (!/^multipart\/form-data;/i.test(type)) fail("Cần gửi biểu mẫu tài liệu.");
  const limit = maxFileSize + 128 * 1024;
  const tooLarge = () => fail("Tệp vượt quá 25 MB.", 413);
  if (Number(req.headers["content-length"]) > limit) tooLarge();
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      tooLarge();
    }
    chunks.push(chunk);
  }
  let form;
  try {
    form = await new Response(Buffer.concat(chunks), { headers: { "Content-Type": type } }).formData();
  } catch {
    fail("Không đọc được biểu mẫu tài liệu.");
  }
  function text(key, max = 250) {
    const value = form.get(key) ?? "";
    if (typeof value !== "string" || value.length > max)
      fail("Thông tin tài liệu không hợp lệ hoặc quá dài.");
    return value.trim();
  }
  const title = text("title"),
    url = text("url", 2048),
    note = text("note", 10000);
  const category = text("category") || categories.at(-1),
    area = text("area") || areas[0];
  if (!title) fail("Nhập tên tài liệu.");
  if (!categories.includes(category) || !areas.includes(area)) fail("Nhóm hoặc vùng cơ thể không hợp lệ.");
  if (url && !["http:", "https:"].includes(URL.parse(url)?.protocol))
    fail("Chỉ chấp nhận liên kết HTTP hoặc HTTPS.");
  const file = form.get("file");
  let attachment;
  if (file?.name) {
    if (file.size > maxFileSize) tooLarge();
    if (
      !file.size ||
      file.name.length > 250 ||
      /[\x00-\x1f/\\]/.test(file.name) ||
      !formats.includes(/\.([a-z]+)$/i.exec(file.name)?.[1].toLowerCase())
    )
      fail("Tệp trống hoặc định dạng không được hỗ trợ.");
    attachment = { filename: file.name, bytes: Buffer.from(await file.arrayBuffer()) };
  }
  return {
    metadata: { title, url, note, category, area, author: text("author"), tags: text("tags", 1000) },
    attachment,
    remove: form.has("removeFile"),
  };
}

export function createDocumentStore(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY, metadata TEXT NOT NULL, updated INTEGER NOT NULL,
    filename TEXT NOT NULL, file BLOB
  )`);
  const missing = () => fail("Không tìm thấy tài liệu.", 404);
  return {
    list() {
      return db
        .prepare(
          "SELECT id,metadata,updated,filename,length(file) AS size FROM documents ORDER BY updated DESC",
        )
        .all()
        .map(({ metadata, ...item }) => ({ ...item, ...JSON.parse(metadata) }));
    },
    file(id) {
      return (
        db.prepare("SELECT filename,file FROM documents WHERE id=? AND file IS NOT NULL").get(id) || missing()
      );
    },
    save(id, { metadata, attachment, remove }) {
      const current = id && db.prepare("SELECT filename FROM documents WHERE id=?").get(id);
      if (id && !current) missing();
      const keep = current && !attachment && !remove;
      const filename = keep ? current.filename : attachment?.filename || "";
      if (!filename && !metadata.url && !metadata.note)
        fail("Thêm tệp, liên kết hoặc ghi chú để lưu tài liệu.");
      const values = [JSON.stringify(metadata), Date.now()];
      if (!id) {
        id = randomUUID();
        db.prepare("INSERT INTO documents(id,metadata,updated,filename,file) VALUES(?,?,?,?,?)").run(
          id,
          ...values,
          filename,
          attachment?.bytes ?? null,
        );
      } else if (keep) {
        db.prepare("UPDATE documents SET metadata=?, updated=? WHERE id=?").run(...values, id);
      } else {
        db.prepare("UPDATE documents SET metadata=?, updated=?, filename=?, file=? WHERE id=?").run(
          ...values,
          filename,
          attachment?.bytes ?? null,
          id,
        );
      }
      return id;
    },
    delete(id) {
      if (!db.prepare("DELETE FROM documents WHERE id=?").run(id).changes) missing();
    },
  };
}
