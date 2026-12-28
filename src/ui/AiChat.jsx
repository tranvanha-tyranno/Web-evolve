import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Send,
  RotateCcw,
  Settings2,
  CheckCircle2,
  AlertCircle,
  LoaderCircle,
} from "lucide-react";
import { aiChat, aiStatus } from "../data/remote.js";
import { patientName } from "./patients.js";
import { toast } from "./dom.js";

const STARTERS = [
  "Tạo ca mới Nguyễn Văn Bình, đau thắt lưng 6/10, SLR phải 55 độ, 3 giai đoạn đầu, tuần 2 buổi",
  "Ghi tái khám hôm nay cho hồ sơ đang mở: đỡ đau còn 3/10, ROM tăng thêm 10 độ",
  "Lưu nháp tái khám để tôi duyệt trước trên web (giữ nguyên các mục đo cũ)",
  "Tóm tắt tiến triển điểm đau NPRS và các chỉ số của hồ sơ đang mở",
];

export function AiChat({ app, auth }) {
  const [status, setStatus] = useState({ loading: true, configured: false, model: "" });
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    let active = true;
    aiStatus()
      .then((res) => {
        if (active) setStatus({ loading: false, configured: Boolean(res.configured), model: res.model || "" });
      })
      .catch(() => {
        if (active) setStatus({ loading: false, configured: false, model: "" });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, busy]);

  async function sendText(rawText) {
    const content = String(rawText ?? input).trim();
    if (!content || busy) return;
    setError("");
    const nextHistory = [...messages, { role: "user", content }];
    setMessages(nextHistory);
    setInput("");
    setBusy(true);

    try {
      const apiMessages = nextHistory.map(({ role, content: text }) => ({
        role,
        content: text,
      }));
      const res = await aiChat({
        messages: apiMessages,
        currentPatientId: app.patient?.id,
      });
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.reply || "Đã xử lý xong.",
          toolEvents: res.toolEvents || [],
        },
      ]);
      if (res.dataChanged) {
        await auth.reloadFromServer({ silent: true });
        toast("Đã cập nhật dữ liệu hồ sơ từ Trợ lý AI.");
      }
    } catch (err) {
      setError(err?.message || "Không gửi được yêu cầu tới AI.");
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function onSubmit(e) {
    e.preventDefault();
    void sendText();
  }

  function onKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void sendText();
    }
  }

  const isAdmin = auth?.user?.role === "admin";

  return (
    <div className="ai-page">
      <div className="sectionhead page-heading">
        <div>
          <span className="eyebrow">
            Nhập liệu nhanh bằng ngôn ngữ tự nhiên
          </span>
          <h2>
            <Sparkles size={24} className="inline-icon" /> Trợ lý AI
          </h2>
          <p>
            Đang mở: <strong>{patientName(app.patient)}</strong> ({app.patient.id})
            {status.configured && status.model ? ` · Model: ${status.model}` : ""}
          </p>
        </div>
        <div className="row">
          {messages.length > 0 && (
            <button
              type="button"
              className="soft"
              onClick={() => {
                setMessages([]);
                setError("");
              }}
              disabled={busy}
            >
              <RotateCcw size={16} />
              Cuộc trò chuyện mới
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className="small"
              data-click="enter"
              data-arg="admin"
            >
              <Settings2 size={16} />
              Cấu hình AI
            </button>
          )}
        </div>
      </div>

      {!status.loading && !status.configured && (
        <section className="card ai-empty" role="status">
          <Sparkles size={28} />
          <h3>Chưa cấu hình Base URL &amp; API Key</h3>
          <p className="muted">
            {isAdmin
              ? "Vào mục Quản trị → Cấu hình AI Chat để nhập Base URL, API Key và tên model tương thích OpenAI."
              : "Vui lòng nhờ quản trị viên cấu hình Base URL, API Key và model trong trang Quản trị."}
          </p>
          {isAdmin && (
            <button
              type="button"
              className="primary"
              data-click="enter"
              data-arg="admin"
            >
              <Settings2 size={18} />
              Mở cấu hình AI
            </button>
          )}
        </section>
      )}

      {(status.loading || status.configured) && (
        <section className="card ai-shell">
          <div className="ai-thread" aria-live="polite">
            {!messages.length && (
              <div className="ai-welcome">
                <p className="muted">
                  Gõ hoặc dán ghi chú thô tiếng Việt (kể cả giọng nói chuyển thành chữ).
                  AI sẽ tự gọi công cụ Evolve để tạo ca mới, ghi tái khám, cập nhật chỉ
                  số ROM/MMT/NPRS và nhật ký tập luyện.
                </p>
                <div className="ai-chips">
                  {STARTERS.map((text) => (
                    <button
                      key={text}
                      type="button"
                      className="ai-chip"
                      onClick={() => {
                        setInput(text);
                        inputRef.current?.focus();
                      }}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={i} className={`ai-msg ${msg.role}`}>
                <div className="ai-bubble">
                  <div className="ai-role">
                    {msg.role === "user" ? "Bạn" : "Trợ lý Evolve"}
                  </div>
                  <div className="ai-text">{msg.content}</div>
                  {msg.toolEvents?.length > 0 && (
                    <div className="ai-tools-list">
                      {msg.toolEvents.map((ev, j) => (
                        <span
                          key={j}
                          className={`ai-tool-badge ${ev.ok ? "ok" : "err"}`}
                        >
                          {ev.ok ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
                          <code>{ev.name}</code>
                          <span>{ev.summary}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {busy && (
              <div className="ai-msg assistant">
                <div className="ai-bubble ai-busy">
                  <LoaderCircle size={16} className="spin" />
                  Đang xử lý và cập nhật dữ liệu…
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {error && (
            <p className="auth-alert ai-error" role="alert">
              {error}
            </p>
          )}

          <form className="ai-composer" onSubmit={onSubmit}>
            <textarea
              ref={inputRef}
              rows={2}
              placeholder="Ví dụ: Ghi tái khám cho Minh hôm nay đau 2/10, SLR âm tính, tập đủ bài giai đoạn 1…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              disabled={busy}
            />
            <button
              type="submit"
              className="primary"
              disabled={busy || !input.trim()}
            >
              <Send size={18} />
              Gửi
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
