import { useCallback, useEffect, useState } from "react";
import {
  ShieldCheck,
  RefreshCw,
  Plus,
  KeyRound,
  Lock,
  Unlock,
  Trash2,
  Eye,
  EyeOff,
  LogOut,
  UsersRound,
  Database,
  FileText,
  Activity,
  Bot,
  Copy,
  Sparkles,
  Save,
} from "lucide-react";
import {
  adminOverview,
  adminListCodes,
  adminCreateCode,
  adminUpdateCode,
  adminDeleteCode,
  adminListSessions,
  adminRevokeOtherSessions,
  adminListAudit,
  adminGetAiConfig,
  adminSaveAiConfig,
  adminTestAiConfig,
} from "../data/remote.js";
import { isSamplePatient } from "../domain/catalog.js";
import { patientName } from "./patients.js";
import { toast } from "./dom.js";

function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour12: false,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function Admin({ app, auth, render }) {
  const [overview, setOverview] = useState(null);
  const [codes, setCodes] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [label, setLabel] = useState("");
  const [role, setRole] = useState("physio");
  const [newCode, setNewCode] = useState("");
  const [showNewCode, setShowNewCode] = useState(false);
  const [creating, setCreating] = useState(false);

  const [rotatingId, setRotatingId] = useState(null);
  const [rotateValue, setRotateValue] = useState("");

  const [aiBaseUrl, setAiBaseUrl] = useState("");
  const [aiModel, setAiModel] = useState("");
  const [aiApiKey, setAiApiKey] = useState("");
  const [aiKeyHint, setAiKeyHint] = useState("");
  const [aiConfigured, setAiConfigured] = useState(false);
  const [showAiKey, setShowAiKey] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const [testingAi, setTestingAi] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ov, cd, ss, au, ai] = await Promise.all([
        adminOverview(),
        adminListCodes(),
        adminListSessions(),
        adminListAudit(50),
        adminGetAiConfig(),
      ]);
      setOverview(ov);
      setCodes(cd.codes || []);
      setSessions(ss.sessions || []);
      setLogs(au.logs || []);
      setAiBaseUrl(ai.baseUrl || "");
      setAiModel(ai.model || "");
      setAiKeyHint(ai.apiKeyHint || "");
      setAiConfigured(Boolean(ai.configured));
    } catch (err) {
      setError(err?.message || "Không tải được dữ liệu quản trị.");
    } finally {
      setLoading(false);
    }
  }, []);

  async function saveAiSettings(e) {
    e.preventDefault();
    setSavingAi(true);
    try {
      const res = await adminSaveAiConfig({
        baseUrl: aiBaseUrl.trim(),
        model: aiModel.trim(),
        ...(aiApiKey.trim() ? { apiKey: aiApiKey.trim() } : {}),
      });
      setAiApiKey("");
      setAiBaseUrl(res.baseUrl || "");
      setAiModel(res.model || "");
      setAiKeyHint(res.apiKeyHint || "");
      setAiConfigured(Boolean(res.configured));
      toast("Đã lưu cấu hình AI Chat.");
    } catch (err) {
      toast(err?.message || "Không lưu được cấu hình AI.");
    } finally {
      setSavingAi(false);
    }
  }

  async function testAiSettings() {
    setTestingAi(true);
    try {
      const res = await adminTestAiConfig({
        baseUrl: aiBaseUrl.trim(),
        model: aiModel.trim(),
        ...(aiApiKey.trim() ? { apiKey: aiApiKey.trim() } : {}),
      });
      toast(`Kết nối thành công tới model: ${res.model}`);
    } catch (err) {
      toast(err?.message || "Kiểm tra kết nối AI thất bại.");
    } finally {
      setTestingAi(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleCreateCode(e) {
    e.preventDefault();
    setCreating(true);
    try {
      await adminCreateCode({
        label: label.trim(),
        role,
        code: newCode.trim(),
      });
      setLabel("");
      setNewCode("");
      setRole("physio");
      toast("Đã tạo mã truy cập mới.");
      await loadAll();
    } catch (err) {
      toast(err?.message || "Không tạo được mã truy cập.");
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(item) {
    const actionText = item.active ? "khóa" : "mở khóa";
    if (!confirm(`Bạn muốn ${actionText} mã "${item.label}"?`)) return;
    try {
      await adminUpdateCode(item.id, { active: !item.active });
      toast(`Đã ${actionText} mã truy cập.`);
      await loadAll();
    } catch (err) {
      toast(err?.message || "Không cập nhật được mã truy cập.");
    }
  }

  async function submitRotate(item) {
    const clean = rotateValue.trim();
    if (clean.length < 6) {
      toast("Mã mới phải có ít nhất 6 ký tự.");
      return;
    }
    try {
      await adminUpdateCode(item.id, { code: clean });
      setRotatingId(null);
      setRotateValue("");
      toast(`Đã đổi mã cho "${item.label}".`);
      await loadAll();
    } catch (err) {
      toast(err?.message || "Không đổi được mã truy cập.");
    }
  }

  async function removeCode(item) {
    if (!confirm(`Xóa vĩnh viễn mã truy cập "${item.label}"?`)) return;
    try {
      await adminDeleteCode(item.id);
      toast("Đã xóa mã truy cập.");
      await loadAll();
    } catch (err) {
      toast(err?.message || "Không xóa được mã truy cập.");
    }
  }

  async function revokeOthers() {
    if (!confirm("Đăng xuất toàn bộ thiết bị / phiên đăng nhập khác?")) return;
    try {
      const res = await adminRevokeOtherSessions();
      toast(`Đã đăng xuất ${res.removed || 0} phiên khác.`);
      await loadAll();
    } catch (err) {
      toast(err?.message || "Không thu hồi được phiên.");
    }
  }

  async function removePatient(p) {
    if (
      !confirm(
        `Xóa vĩnh viễn hồ sơ "${patientName(p)}" (${p.id})? Hành động này không thể hoàn tác.`,
      )
    )
      return;
    const ok = await auth.deletePatient(p.id);
    if (ok) await loadAll();
  }

  const currentCodeId = auth?.user?.codeId;
  const activeAdmins = codes.filter((c) => c.role === "admin" && c.active).length;
  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://<IP-VPS>:18473";
  const mcpUrl = `${origin}/mcp`;
  const httpConfig = JSON.stringify(
    {
      mcpServers: {
        evolve: {
          url: mcpUrl,
          headers: {
            Authorization: "Bearer <MA_TRUY_CAP>",
          },
        },
      },
    },
    null,
    2,
  );
  const stdioConfig = JSON.stringify(
    {
      mcpServers: {
        evolve: {
          command: "node",
          args: ["server/mcp-stdio.js"],
          env: {
            EVOLVE_URL: origin,
            EVOLVE_ACCESS_CODE: "<MA_TRUY_CAP>",
          },
        },
      },
    },
    null,
    2,
  );

  async function copyText(text, msg) {
    try {
      await navigator.clipboard.writeText(text);
      toast(msg);
    } catch {
      toast("Không tự động sao chép được. Hãy bôi đen và copy thủ công.");
    }
  }

  return (
    <div className="admin-page">
      <div className="sectionhead page-heading">
        <div>
          <span className="eyebrow">Toàn quyền quản trị</span>
          <h2>
            <ShieldCheck size={24} className="inline-icon" /> Quản trị hệ thống
          </h2>
          <p>Quản lý mã truy cập, hồ sơ bệnh nhân, phiên đăng nhập và nhật ký.</p>
        </div>
        <button className="soft" onClick={loadAll} disabled={loading}>
          <RefreshCw size={18} />
          Làm mới
        </button>
      </div>

      {error && (
        <div className="notice" role="alert">
          {error}
        </div>
      )}

      <section className="admin-stats" aria-label="Thống kê hệ thống">
        <div className="card stat-card">
          <UsersRound size={20} />
          <strong>{overview ? overview.totalPatients : "—"}</strong>
          <small>
            Hồ sơ ({overview ? `${overview.realPatients} thật · ${overview.samplePatients} mẫu` : "…"})
          </small>
        </div>
        <div className="card stat-card">
          <FileText size={20} />
          <strong>{overview ? overview.totalNotes : "—"}</strong>
          <small>Ghi chú lâm sàng</small>
        </div>
        <div className="card stat-card">
          <Activity size={20} />
          <strong>{overview ? overview.activeSessions : "—"}</strong>
          <small>Phiên đang hoạt động</small>
        </div>
        <div className="card stat-card">
          <Database size={20} />
          <strong>{overview ? formatBytes(overview.dbSizeBytes) : "—"}</strong>
          <small>CSDL · v{overview?.dataVersion ?? "—"}</small>
        </div>
      </section>

      <section className="card admin-section">
        <div className="sectionhead">
          <div>
            <h3>Mã truy cập</h3>
            <p>Mã được băm bảo mật bằng scrypt, không lưu dạng rõ.</p>
          </div>
          <span className="status">{codes.filter((c) => c.active).length} đang bật</span>
        </div>

        <form className="admin-code-form" onSubmit={handleCreateCode}>
          <div className="field">
            <label htmlFor="new-code-label">Tên / mô tả</label>
            <input
              id="new-code-label"
              required
              placeholder="Ví dụ: KTV Lan"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="new-code-role">Quyền hạn</label>
            <select
              id="new-code-role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="physio">Chuyên viên (physio)</option>
              <option value="admin">Quản trị viên (admin)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="new-code-secret">Mã truy cập (≥ 6 ký tự)</label>
            <div className="password-field">
              <input
                id="new-code-secret"
                type={showNewCode ? "text" : "password"}
                autoComplete="new-password"
                spellCheck={false}
                required
                minLength={6}
                placeholder="Nhập mã mới"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
              />
              <button
                type="button"
                className="bare toggle-secret"
                aria-label={showNewCode ? "Ẩn mã mới" : "Hiện mã mới"}
                onClick={() => setShowNewCode((v) => !v)}
              >
                {showNewCode ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
          <button type="submit" className="primary" disabled={creating}>
            <Plus size={18} />
            Thêm mã
          </button>
        </form>

        <div className="tablewrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Tên</th>
                <th>Quyền</th>
                <th>Gợi ý</th>
                <th>Trạng thái</th>
                <th>Lần cuối</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {codes.map((item) => {
                const isSelf = item.id === currentCodeId;
                const isLastAdmin = item.role === "admin" && item.active && activeAdmins <= 1;
                return (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.label}</strong>
                      {isSelf && <span className="sample-pill">Đang dùng</span>}
                    </td>
                    <td>
                      <span className={`role-badge ${item.role}`}>
                        {item.role === "admin" ? "Quản trị" : "Chuyên viên"}
                      </span>
                    </td>
                    <td>
                      <code>{item.codeHint}</code>
                    </td>
                    <td>{item.active ? "Hoạt động" : "Đã khóa"}</td>
                    <td>{formatDateTime(item.lastUsedAt)}</td>
                    <td>
                      <div className="row admin-actions">
                        <button
                          type="button"
                          className="small soft"
                          onClick={() => {
                            setRotatingId(rotatingId === item.id ? null : item.id);
                            setRotateValue("");
                          }}
                        >
                          <KeyRound size={15} />
                          Đổi mã
                        </button>
                        <button
                          type="button"
                          className="small"
                          disabled={isSelf || isLastAdmin}
                          onClick={() => toggleActive(item)}
                        >
                          {item.active ? <Lock size={15} /> : <Unlock size={15} />}
                          {item.active ? "Khóa" : "Mở"}
                        </button>
                        <button
                          type="button"
                          className="small danger"
                          disabled={isSelf || isLastAdmin}
                          onClick={() => removeCode(item)}
                        >
                          <Trash2 size={15} />
                          Xóa
                        </button>
                      </div>
                      {rotatingId === item.id && (
                        <div className="rotate-box">
                          <input
                            type="password"
                            autoComplete="new-password"
                            placeholder="Mã mới (≥ 6 ký tự)"
                            value={rotateValue}
                            onChange={(e) => setRotateValue(e.target.value)}
                          />
                          <button
                            type="button"
                            className="small primary"
                            onClick={() => submitRotate(item)}
                          >
                            Lưu mã
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card admin-section">
        <div className="sectionhead">
          <div>
            <h3>Danh sách hồ sơ</h3>
            <p>Quản lý hoặc xóa các hồ sơ mẫu khi bắt đầu sử dụng chính thức.</p>
          </div>
          <span className="status">{app.data.patients.length} hồ sơ</span>
        </div>
        <div className="tablewrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Bệnh nhân</th>
                <th>Mã</th>
                <th>Ghi chú</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {app.data.patients.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{patientName(p)}</strong>
                    {isSamplePatient(p) && <span className="sample-pill">Mẫu</span>}
                  </td>
                  <td>
                    <code>{p.id}</code>
                  </td>
                  <td>{p.notes?.length || 0}</td>
                  <td>{p.status}</td>
                  <td>
                    <div className="row admin-actions">
                      <button
                        type="button"
                        className="small soft"
                        onClick={() => {
                          app.selectPatient(p.id);
                          render();
                        }}
                      >
                        Mở
                      </button>
                      <button
                        type="button"
                        className="small danger"
                        disabled={app.data.patients.length <= 1}
                        onClick={() => removePatient(p)}
                      >
                        <Trash2 size={15} />
                        Xóa
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card admin-section">
        <div className="sectionhead">
          <div>
            <h3>
              <Sparkles size={20} className="inline-icon" /> Cấu hình AI Chat (Base URL &amp; API Key)
            </h3>
            <p>
              Hỗ trợ mọi nhà cung cấp chuẩn OpenAI Chat Completions để chat nhập liệu
              trực tiếp ở mục <strong>Trợ lý AI</strong>.
            </p>
          </div>
          <span className="status">
            {aiConfigured ? "Đã cấu hình" : "Chưa cấu hình"}
          </span>
        </div>
        <form className="ai-config-form" onSubmit={saveAiSettings}>
          <div className="ai-config-grid">
            <div className="field">
              <label htmlFor="ai-base-url">Base URL</label>
              <input
                id="ai-base-url"
                type="url"
                placeholder="https://api.openai.com/v1"
                value={aiBaseUrl}
                onChange={(e) => setAiBaseUrl(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ai-model">Model</label>
              <input
                id="ai-model"
                type="text"
                placeholder="Ví dụ: gpt-4o-mini, gpt-4.1, ..."
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ai-api-key">
                API Key {aiKeyHint && <span className="muted">(đang lưu: {aiKeyHint})</span>}
              </label>
              <div className="password-field">
                <input
                  id="ai-api-key"
                  type={showAiKey ? "text" : "password"}
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder={aiKeyHint ? "Để trống để giữ key hiện tại" : "sk-..."}
                  value={aiApiKey}
                  onChange={(e) => setAiApiKey(e.target.value)}
                />
                <button
                  type="button"
                  className="bare toggle-secret"
                  aria-label={showAiKey ? "Ẩn API Key" : "Hiện API Key"}
                  onClick={() => setShowAiKey((v) => !v)}
                >
                  {showAiKey ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>
          </div>
          <div className="row">
            <button type="submit" className="primary" disabled={savingAi}>
              <Save size={16} />
              {savingAi ? "Đang lưu…" : "Lưu cấu hình"}
            </button>
            <button
              type="button"
              className="soft"
              disabled={testingAi || (!aiBaseUrl.trim() || !aiModel.trim() || (!aiApiKey.trim() && !aiKeyHint))}
              onClick={testAiSettings}
            >
              <RefreshCw size={16} />
              {testingAi ? "Đang kiểm tra…" : "Kiểm tra kết nối"}
            </button>
          </div>
          <p className="muted mcp-note">
            API Key chỉ được lưu phía máy chủ SQLite, không bao giờ gửi ngược về trình duyệt.
          </p>
        </form>
      </section>

      <section className="card admin-section">
        <div className="sectionhead">
          <div>
            <h3>
              <Bot size={20} className="inline-icon" /> Kết nối AI (MCP Server)
            </h3>
            <p>
              Cho phép trợ lý AI đọc/tạo/điều chỉnh hồ sơ, lộ trình, ghi chú SOAP,
              chỉ số đau/ROM/MMT, chương trình bài tập và nhật ký tập luyện.
            </p>
          </div>
          <span className="status">16 tools · 3 prompts · 2 resources</span>
        </div>
        <div className="mcp-grid">
          <div className="mcp-block">
            <div className="mcp-head">
              <strong>Streamable HTTP (khuyên dùng)</strong>
              <button
                type="button"
                className="small soft"
                onClick={() => copyText(httpConfig, "Đã sao chép cấu hình HTTP MCP.")}
              >
                <Copy size={15} />
                Sao chép
              </button>
            </div>
            <pre className="mcp-snippet">
              <code>{httpConfig}</code>
            </pre>
          </div>
          <div className="mcp-block">
            <div className="mcp-head">
              <strong>Local Stdio Proxy (cho ứng dụng chỉ hỗ trợ stdio)</strong>
              <button
                type="button"
                className="small soft"
                onClick={() => copyText(stdioConfig, "Đã sao chép cấu hình Stdio MCP.")}
              >
                <Copy size={15} />
                Sao chép
              </button>
            </div>
            <pre className="mcp-snippet">
              <code>{stdioConfig}</code>
            </pre>
          </div>
        </div>
        <p className="muted mcp-note">
          Endpoint: <code>{mcpUrl}</code> · Nên tạo một mã truy cập riêng cho AI ở bảng
          phía trên và thay vào <code>&lt;MA_TRUY_CAP&gt;</code>. Mọi thao tác của AI đều
          được ghi lại trong Nhật ký hoạt động.
        </p>
      </section>

      <section className="card admin-section">
        <div className="sectionhead">
          <div>
            <h3>Phiên đăng nhập</h3>
            <p>Các thiết bị đang giữ phiên đăng nhập hợp lệ.</p>
          </div>
          <button
            type="button"
            className="small"
            disabled={sessions.filter((s) => !s.current).length === 0}
            onClick={revokeOthers}
          >
            <LogOut size={15} />
            Đăng xuất thiết bị khác
          </button>
        </div>
        <div className="tablewrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Mã truy cập</th>
                <th>Quyền</th>
                <th>IP</th>
                <th>Hoạt động cuối</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td>
                    <strong>{s.label}</strong>
                    {s.current && <span className="sample-pill">Phiên này</span>}
                  </td>
                  <td>{s.role === "admin" ? "Quản trị" : "Chuyên viên"}</td>
                  <td>
                    <code>{s.ip || "—"}</code>
                  </td>
                  <td>{formatDateTime(s.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card admin-section">
        <div className="sectionhead">
          <div>
            <h3>Nhật ký hoạt động</h3>
            <p>50 sự kiện bảo mật và quản trị gần nhất.</p>
          </div>
        </div>
        <div className="tablewrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Người thực hiện</th>
                <th>Hành động</th>
                <th>Chi tiết</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{formatDateTime(log.at)}</td>
                  <td>{log.actorLabel || "—"}</td>
                  <td>
                    <code>{log.action}</code>
                  </td>
                  <td>{log.detail}</td>
                  <td>
                    <code>{log.ip || "—"}</code>
                  </td>
                </tr>
              ))}
              {!logs.length && (
                <tr>
                  <td colSpan={5} className="empty">
                    Chưa có nhật ký.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
