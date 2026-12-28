import { useState } from "react";
import { Eye, EyeOff, LockKeyhole, Moon, Sun, ArrowRight } from "lucide-react";
import { authLogin } from "../data/remote.js";

export function Login({ onSuccess }) {
  const [code, setCode] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError("Vui lòng nhập mã truy cập.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await authLogin(trimmed);
      setCode("");
      await onSuccess(res.user);
    } catch (err) {
      setError(err?.message || "Mã truy cập không đúng.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <button
        type="button"
        className="bare auth-theme"
        aria-label="Giao diện"
        id="theme"
        data-click="themePicker"
      >
        <Sun />
        <Moon />
      </button>
      <section className="card auth-card" aria-labelledby="login-title">
        <div className="auth-brand">
          <img src="evolve-logo.png" alt="Evolve Physiotherapy" />
          <div>
            evolve<span>.</span>
            <small>PHYSIOTHERAPY</small>
          </div>
        </div>
        <h1 id="login-title">Đăng nhập hệ thống</h1>
        <p className="muted auth-lead">
          Nhập mã truy cập được cấp để mở hồ sơ điều trị lâm sàng.
        </p>
        <form onSubmit={submit} className="auth-form">
          <div className="field">
            <label htmlFor="access-code">Mã truy cập</label>
            <div className="password-field">
              <LockKeyhole className="field-icon" size={18} aria-hidden="true" />
              <input
                id="access-code"
                name="code"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                enterKeyHint="done"
                required
                autoFocus
                placeholder="Nhập mã truy cập"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <button
                type="button"
                className="bare toggle-secret"
                aria-label={show ? "Ẩn mã truy cập" : "Hiện mã truy cập"}
                aria-pressed={show}
                onClick={() => setShow((v) => !v)}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          {error && (
            <p className="auth-alert" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="primary wide"
            disabled={busy}
          >
            {busy ? "Đang xác thực…" : "Đăng nhập"}
            {!busy && <ArrowRight size={18} />}
          </button>
        </form>
      </section>
    </main>
  );
}
