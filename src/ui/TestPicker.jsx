import { useState, useRef } from "react";
import { Check, ExternalLink, Library, ChevronLeft, ChevronRight } from "lucide-react";
import {
  catalog,
  refs,
  regions,
  levels,
  stages,
  fold,
  appendMeasurements,
  stageFor,
} from "../domain/library.js";
import { Documents } from "./Documents.jsx";
import { Filter, LibraryDialog, SearchField } from "./LibraryControls.jsx";

const groups = [...new Set(catalog.map((t) => t.category))];
const pageSize = 12;
let searchIndex;
function searchText(t) {
  searchIndex ??= new Map(
    catalog.map((test) => [
      test,
      fold(
        [
          test.name,
          test.viName,
          test.category,
          test.group,
          regions[test.area],
          test.desc,
          ...test.rows.flatMap((r) => [r.name, r.viName]),
        ].join(" "),
      ),
    ]),
  );
  return searchIndex.get(t);
}

export function SourceLink({ source }) {
  if (!Object.hasOwn(refs, source)) return null;
  const [label, url] = refs[source];
  return (
    <a className="lib-source" title={label} href={url} rel="noopener noreferrer" target="_blank">
      Nguồn <ExternalLink size={14} />
    </a>
  );
}

function TestCard({ test, selected, toggle }) {
  const keys = test.rows.map((_, i) => `${test.id}:${i}`);
  const all = keys.every((key) => selected.has(key));
  return (
    <article className="lib-test">
      <div className="lib-test-meta">
        <small>
          {regions[test.area]} · {levels[test.level]}
        </small>
        <SourceLink source={test.src} />
      </div>
      <h3>{test.viName}</h3>
      <p>{test.desc}</p>
      {keys.length > 1 && (
        <button className="link" onClick={() => toggle(keys, !all)}>
          {all ? "Bỏ chọn nhóm" : `Chọn cả nhóm (${keys.length})`}
        </button>
      )}
      <div className="lib-rows">
        {test.rows.map((row, i) => (
          <label key={keys[i]} className="lib-check">
            <input
              type="checkbox"
              checked={selected.has(keys[i])}
              onChange={(e) => toggle([keys[i]], e.target.checked)}
            />
            <span>{row.viName}</span>
            <small>{[row.side === "—" ? "" : row.side, row.unit].filter(Boolean).join(" · ")}</small>
          </label>
        ))}
      </div>
    </article>
  );
}

export function TestPicker({ auth, app, close, insert }) {
  const [docs, setDocs] = useState(false);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState(() => stageFor(app.tab, app.currentPhase()?.key));
  const scroll = useRef(null);
  const [group, setGroup] = useState("");
  const [region, setRegion] = useState("");
  const [level, setLevel] = useState("");
  const [selected, setSelected] = useState(new Set());
  const [page, setPage] = useState(0);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const results = catalog.filter(
    (t) =>
      (!stage || t.phases.includes(stage)) &&
      (!group || group === t.category) &&
      (!region || region === t.area) &&
      (!level || level === t.level) &&
      words.every((w) => searchText(t).includes(w)),
  );
  const pages = Math.ceil(results.length / pageSize);
  function goTo(index) {
    setPage(index);
    scroll.current.scrollTop = 0;
  }
  function toggle(keys, checked) {
    const next = new Set(selected);
    for (const key of keys) checked ? next.add(key) : next.delete(key);
    setSelected(next);
  }
  function filter(set) {
    return (value) => {
      set(value);
      setPage(0);
    };
  }
  function clear() {
    setQuery("");
    setStage("");
    setGroup("");
    setRegion("");
    setLevel("");
    setPage(0);
  }
  const rows = app.draft.objective;
  const next = appendMeasurements(rows, selected);
  const count = next.length - rows.length;
  return (
    <LibraryDialog
      title={docs ? "Tài liệu tham khảo" : "Thư viện nghiệm pháp"}
      close={docs ? () => setDocs(false) : close}
      wide
    >
      {docs ? (
        <div className="lib-scroll">
          <Documents auth={auth} back={() => setDocs(false)} />
        </div>
      ) : (
        <>
          <div className="lib-scroll" ref={scroll}>
            <div className="lib-search-row">
              <SearchField
                label="Tìm nghiệm pháp"
                placeholder="Tìm tên, từ viết tắt hoặc mục đo…"
                value={query}
                change={filter(setQuery)}
              />
              {auth?.isServer && (
                <button className="soft" onClick={() => setDocs(true)}>
                  <Library size={18} />
                  Thư viện tài liệu
                </button>
              )}
            </div>
            <div className="lib-filters">
              <Filter
                label="Giai đoạn"
                options={stages}
                empty="Mọi giai đoạn"
                value={stage}
                change={filter(setStage)}
              />
              <Filter
                label="Nhóm nghiệm pháp"
                options={groups}
                empty="Tất cả nhóm"
                value={group}
                change={filter(setGroup)}
              />
              <Filter
                label="Vùng cơ thể"
                options={Object.entries(regions)}
                empty="Tất cả vùng"
                value={region}
                change={filter(setRegion)}
              />
              <Filter
                label="Cấp độ"
                options={Object.entries(levels)}
                empty="Mọi cấp độ"
                value={level}
                change={filter(setLevel)}
              />
            </div>
            <div className="lib-status">
              <small role="status">
                {results.length} / {catalog.length} nghiệm pháp
              </small>
              <button className="link" onClick={clear}>
                Xóa bộ lọc
              </button>
            </div>
            <p className="lib-hint">
              Chọn mục để ghi kết quả thực tế. Các mẫu không tự chấm điểm hoặc kết luận lâm sàng.
            </p>
            {!results.length && (
              <div className="lib-empty">
                <h3>Không có nghiệm pháp phù hợp</h3>
                <p>Thử chọn “Mọi giai đoạn” hoặc xóa bộ lọc.</p>
              </div>
            )}
            <div className="lib-grid" key={page}>
              {results.slice(page * pageSize, (page + 1) * pageSize).map((t) => (
                <TestCard key={t.id} test={t} selected={selected} toggle={toggle} />
              ))}
            </div>
          </div>
          <footer>
            {pages > 1 && (
              <div className="lib-pages">
                <button
                  className="bare"
                  aria-label="Trang trước"
                  disabled={!page}
                  onClick={() => goTo(page - 1)}
                >
                  <ChevronLeft />
                </button>
                {page + 1} / {pages}
                <button
                  className="bare"
                  aria-label="Trang sau"
                  disabled={page + 1 === pages}
                  onClick={() => goTo(page + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
            <div className="spacer" />
            {selected.size > 0 && (
              <button className="link" onClick={() => setSelected(new Set())}>
                Bỏ chọn ({selected.size})
              </button>
            )}
            {selected.size > count && <small>{selected.size - count} mục trùng</small>}
            <button className="primary" disabled={!count} onClick={() => insert(next)}>
              <Check size={18} />
              Thêm {count} mục đo
            </button>
          </footer>
        </>
      )}
    </LibraryDialog>
  );
}
