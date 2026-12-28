import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  LibraryBig,
  Link2,
  NotebookText,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { listDocuments, saveDocument, deleteDocument } from "../data/remote.js";
import { categories, areas, maxFileSize, formats } from "../shared/documents.js";
import { fold } from "../domain/library.js";
import { LibraryDialog, SearchField, Filter } from "./LibraryControls.jsx";

function DocumentEditor({ item, close, saved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (data.get("file")?.size > maxFileSize) return setError("Chọn tệp có dung lượng tối đa 25 MB.");
    setBusy(true);
    try {
      await saveDocument(item.id, data);
      saved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <LibraryDialog title={item.id ? "Sửa tài liệu" : "Thêm tài liệu"} close={close} busy={busy}>
      <form onSubmit={submit} className="lib-form">
        <p className="notice">
          Mọi thành viên phòng khám đều có thể xem và tải tài liệu. Chỉ chia sẻ tài liệu được phép, không chứa
          thông tin bệnh nhân.
        </p>
        <label>
          Tên tài liệu
          <input
            name="title"
            required
            maxLength={250}
            defaultValue={item.title}
            placeholder="Tên sách, bài báo hoặc quy trình"
          />
        </label>
        <div className="lib-pair">
          <label>
            Nhóm tài liệu
            <select name="category" defaultValue={item.category || categories.at(-1)}>
              {categories.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Vùng cơ thể
            <select name="area" defaultValue={item.area}>
              {areas.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Tác giả / nguồn
            <input name="author" maxLength={250} defaultValue={item.author} />
          </label>
          <label>
            Từ khóa
            <input name="tags" maxLength={1000} placeholder="ROM vai, HHD…" defaultValue={item.tags} />
          </label>
        </div>
        <strong>Thêm ít nhất một tệp, liên kết hoặc ghi chú</strong>
        {item.filename && (
          <label className="lib-check">
            <input type="checkbox" name="removeFile" />
            Bỏ tệp hiện tại: {item.filename}
          </label>
        )}
        <label>
          {item.filename ? "Thay tệp" : "Tệp đính kèm"} · tối đa 25 MB
          <input name="file" type="file" accept={formats.map((f) => "." + f).join(",")} />
        </label>
        <label>
          Liên kết tham khảo
          <input type="url" name="url" maxLength={2048} placeholder="https://…" defaultValue={item.url} />
        </label>
        <label>
          Ghi chú
          <textarea name="note" maxLength={10000} defaultValue={item.note} />
        </label>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button disabled={busy} type="button" onClick={close}>
            Hủy
          </button>
          <button disabled={busy} className="primary">
            {busy ? "Đang lưu…" : "Lưu tài liệu"}
          </button>
        </footer>
      </form>
    </LibraryDialog>
  );
}

function DocumentCard({ item, edit, remove }) {
  const Icon = item.filename ? FileText : item.url ? Link2 : NotebookText;
  return (
    <article className="lib-doc card">
      <div className="lib-doc-head">
        <span className="lib-icon">
          <Icon />
        </span>
        <div>
          <h3>{item.title}</h3>
          {item.author && <small>{item.author}</small>}
        </div>
      </div>
      <div className="lib-tags">
        <span>{item.category}</span>
        <span>{item.area}</span>
      </div>
      {item.note && <p>{item.note}</p>}
      {item.tags && <small>Từ khóa: {item.tags}</small>}
      {item.filename && (
        <small>
          {item.filename} ·{" "}
          {item.size >= 1048576
            ? (item.size / 1048576).toFixed(1) + " MB"
            : Math.ceil(item.size / 1024) + " KB"}
        </small>
      )}
      <div className="lib-doc-actions">
        {item.filename && (
          <a href={`/api/documents/${item.id}/file`} download={item.filename}>
            <Download />
            Tải tệp
          </a>
        )}
        {item.url && (
          <a target="_blank" rel="noopener noreferrer" href={item.url}>
            <ExternalLink />
            Mở nguồn
          </a>
        )}
        <span className="spacer" />
        {edit && (
          <>
            <button
              className="bare"
              aria-label={`Sửa ${item.title}`}
              title="Sửa tài liệu"
              onClick={() => edit(item)}
            >
              <Pencil />
            </button>
            <button
              className="bare danger"
              aria-label={`Xóa ${item.title}`}
              title="Xóa tài liệu"
              onClick={() => remove(item)}
            >
              <Trash2 />
            </button>
          </>
        )}
      </div>
    </article>
  );
}

export function Documents({ auth, back }) {
  const admin = auth.user?.role === "admin";
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [area, setArea] = useState("");
  function reset() {
    setQuery("");
    setCategory("");
    setArea("");
  }
  function refresh() {
    setItems(null);
    setError("");
    setReload((n) => n + 1);
  }
  useEffect(() => {
    let active = true;
    listDocuments().then(
      ({ documents }) => {
        if (active) setItems(documents);
      },
      (err) => {
        if (active) setError(err.message);
      },
    );
    return () => {
      active = false;
    };
  }, [reload]);
  async function remove(item) {
    if (!confirm(`Xóa “${item.title}” khỏi thư viện chung của phòng khám?`)) return;
    try {
      await deleteDocument(item.id);
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }
  const q = fold(query);
  const results = items?.filter(
    (d) =>
      (!category || category === d.category) &&
      (!area || area === d.area) &&
      (!q || fold([d.title, d.tags, d.author, d.note, d.filename, d.area, d.category].join(" ")).includes(q)),
  );
  return (
    <section className="lib-docs">
      <div className="lib-hero">
        <span className="lib-icon">
          <LibraryBig />
        </span>
        <div>
          <span className="eyebrow">Dùng chung · Phòng khám</span>
          {back ? <h3>Thư viện tài liệu</h3> : <h2>Thư viện tài liệu</h2>}
        </div>
        <div className="row">
          {back && (
            <button onClick={back}>
              <ArrowLeft />
              Về nghiệm pháp
            </button>
          )}
          {admin && (
            <button className="primary" onClick={() => setEditing({})}>
              <Plus />
              Thêm tài liệu
            </button>
          )}
        </div>
      </div>
      <div className="lib-doc-filters">
        <SearchField
          label="Tìm tài liệu"
          placeholder="Tìm tên, tác giả, từ khóa…"
          value={query}
          change={setQuery}
        />
        <Filter
          label="Nhóm tài liệu"
          empty="Tất cả nhóm"
          options={categories}
          value={category}
          change={setCategory}
        />
        <Filter label="Vùng cơ thể" empty="Tất cả vùng" options={areas} value={area} change={setArea} />
      </div>
      <div className="lib-status">
        <small role="status">
          {items
            ? `${results.length} / ${items.length} tài liệu · Mới cập nhật trước`
            : error
              ? "Không thể tải thư viện"
              : "Đang tải thư viện…"}
        </small>
        {(query || area || category) && (
          <button className="link" onClick={reset}>
            Xóa bộ lọc
          </button>
        )}
        <button className="bare" title="Làm mới" aria-label="Làm mới thư viện" onClick={refresh}>
          <RefreshCw size={17} />
        </button>
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {results?.length === 0 && (
        <div className="lib-empty card">
          <BookOpen size={38} />
          <h3>{items.length ? "Không tìm thấy tài liệu" : "Chưa có tài liệu"}</h3>
          <p>
            {items.length
              ? "Thử từ khóa khác hoặc xóa bộ lọc."
              : admin
                ? "Thêm sách, bài báo hoặc quy trình để đồng nghiệp cùng tra cứu."
                : "Tài liệu do quản trị viên thêm sẽ xuất hiện tại đây."}
          </p>
        </div>
      )}
      <div className="lib-grid">
        {results?.map((item) => (
          <DocumentCard key={item.id} item={item} edit={admin ? setEditing : null} remove={remove} />
        ))}
      </div>
      {editing && (
        <DocumentEditor
          item={editing}
          close={() => setEditing(null)}
          saved={() => {
            setEditing(null);
            reset();
            refresh();
          }}
        />
      )}
    </section>
  );
}
