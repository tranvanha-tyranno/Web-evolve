import { DatabaseSync } from "node:sqlite";
import { createDocumentStore } from './documents.js';
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { demoData } from "../src/data/demo.js";
import { normalizeData } from "../src/data/repository.js";
import { isSamplePatient } from "../src/domain/catalog.js";
import { hashCode, verifyCode, verifyDummy, maskCode } from "./auth.js";

const VALID_ROLES = new Set(["admin", "physio"]);
const MIN_CODE_LENGTH = 6;
const MAX_CODES = 50;

function httpError(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  Object.assign(err, extra);
  return err;
}

export function openDatabase(config) {
  if (config.dbPath !== ":memory:") {
    mkdirSync(path.dirname(config.dbPath), { recursive: true });
  }
  const db = new DatabaseSync(config.dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      sort_order INTEGER NOT NULL,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS phase_drafts (
      scope_key TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS access_codes (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'physio')),
      code_hash TEXT NOT NULL,
      code_hint TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      last_used_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      code_id TEXT NOT NULL REFERENCES access_codes(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      role TEXT NOT NULL,
      ip TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      actor_code_id TEXT,
      actor_label TEXT,
      action TEXT NOT NULL,
      detail TEXT,
      ip TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_logs(at);
  `);

  function withTransaction(fn, immediate = true) {
    db.exec(immediate ? "BEGIN IMMEDIATE" : "BEGIN");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback failure if transaction already ended.
      }
      throw err;
    }
  }

  function getMeta(key) {
    const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(key);
    return row ? row.value : null;
  }

  function setMeta(key, value) {
    db.prepare(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(key, String(value));
  }

  function writeClinicData(normalized, now = new Date().toISOString()) {
    db.exec("DELETE FROM patients");
    db.exec("DELETE FROM phase_drafts");
    const insertPatient = db.prepare(
      "INSERT INTO patients (id, sort_order, data, updated_at) VALUES (?, ?, ?, ?)",
    );
    normalized.patients.forEach((p, idx) => {
      insertPatient.run(p.id, idx, JSON.stringify(p), now);
    });
    const insertDraft = db.prepare(
      "INSERT INTO phase_drafts (scope_key, patient_id, data, updated_at) VALUES (?, ?, ?, ?)",
    );
    for (const [scopeKey, draft] of Object.entries(normalized.phaseDrafts)) {
      const patientId = scopeKey.split("|")[0];
      insertDraft.run(scopeKey, patientId, JSON.stringify(draft), now);
    }
    setMeta("selected_patient", normalized.selected);
  }

  // First-boot idempotent seed.
  withTransaction(() => {
    const now = new Date().toISOString();
    const codeCount = db
      .prepare("SELECT COUNT(*) AS count FROM access_codes")
      .get().count;
    if (codeCount === 0) {
      db.prepare(
        `INSERT INTO access_codes (id, label, role, code_hash, code_hint, active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
      ).run(
        "code_admin_1",
        "Quản trị viên (Mã 1)",
        "admin",
        hashCode(config.adminAccessCode),
        maskCode(config.adminAccessCode),
        now,
      );
    }

    if (!getMeta("initialized")) {
      const initial = normalizeData(demoData());
      writeClinicData(initial, now);
      setMeta("data_version", "1");
      setMeta("initialized", "1");
    }
  });

  function readDataInternal() {
    const version = Number(getMeta("data_version") || "1");
    const patientRows = db
      .prepare("SELECT data FROM patients ORDER BY sort_order ASC")
      .all();
    const patients = patientRows.map((r) => JSON.parse(r.data));
    const draftRows = db
      .prepare("SELECT scope_key, data FROM phase_drafts")
      .all();
    const phaseDrafts = {};
    for (const row of draftRows) {
      phaseDrafts[row.scope_key] = JSON.parse(row.data);
    }
    const storedSelected = getMeta("selected_patient");
    const selected = patients.some((p) => p.id === storedSelected)
      ? storedSelected
      : patients[0]?.id || "";
    return {
      version,
      data: {
        patients,
        selected,
        phaseDrafts,
        drafts: {},
      },
    };
  }

  function countActiveAdmins(excludeId = null) {
    if (excludeId) {
      return db
        .prepare(
          "SELECT COUNT(*) AS count FROM access_codes WHERE role = 'admin' AND active = 1 AND id != ?",
        )
        .get(excludeId).count;
    }
    return db
      .prepare(
        "SELECT COUNT(*) AS count FROM access_codes WHERE role = 'admin' AND active = 1",
      )
      .get().count;
  }

  function normalizeAccessInput(rawCode) {
    const code = String(rawCode ?? "").trim();
    if (code.length < MIN_CODE_LENGTH) {
      throw httpError(
        400,
        `Mã truy cập phải có ít nhất ${MIN_CODE_LENGTH} ký tự.`,
      );
    }
    if (code.length > 128) {
      throw httpError(400, "Mã truy cập tối đa 128 ký tự.");
    }
    return code;
  }

  function findDuplicateActiveCode(plainCode, excludeId = null) {
    const rows = excludeId
      ? db
          .prepare(
            "SELECT id, code_hash FROM access_codes WHERE active = 1 AND id != ?",
          )
          .all(excludeId)
      : db
          .prepare("SELECT id, code_hash FROM access_codes WHERE active = 1")
          .all();
    return rows.find((r) => verifyCode(plainCode, r.code_hash)) || null;
  }

  function sanitizeCodeRow(row) {
    return {
      id: row.id,
      label: row.label,
      role: row.role,
      codeHint: row.code_hint,
      active: Boolean(row.active),
      createdAt: row.created_at,
      lastUsedAt: row.last_used_at,
    };
  }

  return {
    documents: createDocumentStore(db),
    ping() {
      db.prepare("SELECT 1").get();
      return true;
    },
    close() {
      db.close();
    },
    getData() {
      return readDataInternal();
    },
    saveData(expectedVersion, rawData) {
      let normalized;
      try {
        normalized = normalizeData(rawData);
      } catch (err) {
        throw httpError(400, err.message || "Cấu trúc hồ sơ không hợp lệ.");
      }
      const hasExpected =
        typeof expectedVersion === "number" && Number.isInteger(expectedVersion);
      if (!hasExpected) {
        throw httpError(400, "Thiếu phiên bản dữ liệu đồng bộ.");
      }
      return withTransaction(() => {
        const currentVersion = Number(getMeta("data_version") || "1");
        if (currentVersion !== expectedVersion) {
          throw httpError(
            409,
            "Dữ liệu đã được cập nhật từ phiên làm việc khác.",
            { version: currentVersion },
          );
        }
        const nextVersion = currentVersion + 1;
        writeClinicData(normalized);
        setMeta("data_version", String(nextVersion));
        return { version: nextVersion };
      });
    },
    restoreData(rawData) {
      let normalized;
      try {
        normalized = normalizeData(rawData);
      } catch (err) {
        throw httpError(400, err.message || "Bản sao JSON không hợp lệ.");
      }
      return withTransaction(() => {
        const nextVersion = Number(getMeta("data_version") || "1") + 1;
        writeClinicData(normalized);
        setMeta("data_version", String(nextVersion));
        return { version: nextVersion, data: readDataInternal().data };
      });
    },
    deletePatient(patientId) {
      return withTransaction(() => {
        const rows = db
          .prepare("SELECT id FROM patients ORDER BY sort_order ASC")
          .all();
        if (!rows.some((r) => r.id === patientId)) {
          throw httpError(404, "Không tìm thấy hồ sơ bệnh nhân.");
        }
        if (rows.length <= 1) {
          throw httpError(400, "Không thể xóa hồ sơ duy nhất còn lại.");
        }
        db.prepare("DELETE FROM patients WHERE id = ?").run(patientId);
        db.prepare("DELETE FROM phase_drafts WHERE patient_id = ?").run(
          patientId,
        );
        const remaining = rows.filter((r) => r.id !== patientId);
        if (getMeta("selected_patient") === patientId) {
          setMeta("selected_patient", remaining[0].id);
        }
        const nextVersion = Number(getMeta("data_version") || "1") + 1;
        setMeta("data_version", String(nextVersion));
        return { version: nextVersion, data: readDataInternal().data };
      });
    },
    mutateData(mutatorFn) {
      return withTransaction(() => {
        const current = readDataInternal();
        const result = mutatorFn(current.data);
        let normalized;
        try {
          normalized = normalizeData(current.data);
        } catch (err) {
          throw httpError(400, err.message || "Cấu trúc hồ sơ không hợp lệ.");
        }
        const nextVersion = current.version + 1;
        writeClinicData(normalized);
        setMeta("data_version", String(nextVersion));
        return { version: nextVersion, result };
      });
    },
    authenticateCode(rawCode) {
      const candidate = String(rawCode ?? "").trim();
      if (!candidate || candidate.length > 128) {
        verifyDummy(candidate);
        return null;
      }
      const rows = db
        .prepare("SELECT * FROM access_codes WHERE active = 1")
        .all();
      let matched = null;
      for (const row of rows) {
        if (verifyCode(candidate, row.code_hash)) {
          matched = row;
          break;
        }
      }
      if (!matched) {
        if (rows.length === 0) verifyDummy(candidate);
        return null;
      }
      const now = new Date().toISOString();
      db.prepare("UPDATE access_codes SET last_used_at = ? WHERE id = ?").run(
        now,
        matched.id,
      );
      return sanitizeCodeRow({ ...matched, last_used_at: now });
    },
    listCodes() {
      return db
        .prepare("SELECT * FROM access_codes ORDER BY created_at ASC")
        .all()
        .map(sanitizeCodeRow);
    },
    createCode({ label, role, code }) {
      const cleanLabel = String(label ?? "").trim();
      if (!cleanLabel) throw httpError(400, "Nhập tên hiển thị cho mã truy cập.");
      if (cleanLabel.length > 80)
        throw httpError(400, "Tên hiển thị tối đa 80 ký tự.");
      if (!VALID_ROLES.has(role)) throw httpError(400, "Vai trò không hợp lệ.");
      const cleanCode = normalizeAccessInput(code);
      const count = db
        .prepare("SELECT COUNT(*) AS count FROM access_codes")
        .get().count;
      if (count >= MAX_CODES) {
        throw httpError(400, `Đã đạt giới hạn tối đa ${MAX_CODES} mã truy cập.`);
      }
      if (findDuplicateActiveCode(cleanCode)) {
        throw httpError(409, "Mã truy cập này đang được sử dụng.");
      }
      const id = `code_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO access_codes (id, label, role, code_hash, code_hint, active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
      ).run(id, cleanLabel, role, hashCode(cleanCode), maskCode(cleanCode), now);
      return sanitizeCodeRow(
        db.prepare("SELECT * FROM access_codes WHERE id = ?").get(id),
      );
    },
    updateCode(id, patch, currentCodeId) {
      const existing = db
        .prepare("SELECT * FROM access_codes WHERE id = ?")
        .get(id);
      if (!existing) throw httpError(404, "Không tìm thấy mã truy cập.");

      const nextLabel =
        patch.label !== undefined ? String(patch.label).trim() : existing.label;
      if (!nextLabel) throw httpError(400, "Tên hiển thị không được để trống.");
      if (nextLabel.length > 80)
        throw httpError(400, "Tên hiển thị tối đa 80 ký tự.");

      const nextRole = patch.role !== undefined ? patch.role : existing.role;
      if (!VALID_ROLES.has(nextRole))
        throw httpError(400, "Vai trò không hợp lệ.");

      const nextActive =
        patch.active !== undefined
          ? patch.active
            ? 1
            : 0
          : existing.active;

      if (id === currentCodeId && (!nextActive || nextRole !== "admin")) {
        throw httpError(
          400,
          "Không thể tự khóa hoặc hạ quyền mã bạn đang đăng nhập.",
        );
      }

      if (
        existing.role === "admin" &&
        existing.active === 1 &&
        (nextRole !== "admin" || !nextActive) &&
        countActiveAdmins(id) === 0
      ) {
        throw httpError(
          400,
          "Phải giữ lại ít nhất một mã quản trị viên đang hoạt động.",
        );
      }

      let nextHash = existing.code_hash;
      let nextHint = existing.code_hint;
      let rotated = false;
      if (patch.code !== undefined && String(patch.code).trim() !== "") {
        const cleanCode = normalizeAccessInput(patch.code);
        if (nextActive && findDuplicateActiveCode(cleanCode, id)) {
          throw httpError(409, "Mã truy cập này đang được sử dụng.");
        }
        nextHash = hashCode(cleanCode);
        nextHint = maskCode(cleanCode);
        rotated = true;
      } else if (nextActive && !existing.active) {
        // Reactivating: keep existing hash.
      }

      withTransaction(() => {
        db.prepare(
          `UPDATE access_codes
           SET label = ?, role = ?, active = ?, code_hash = ?, code_hint = ?
           WHERE id = ?`,
        ).run(nextLabel, nextRole, nextActive, nextHash, nextHint, id);
        if (!nextActive || rotated) {
          db.prepare("DELETE FROM sessions WHERE code_id = ?").run(id);
        } else {
          db.prepare(
            "UPDATE sessions SET label = ?, role = ? WHERE code_id = ?",
          ).run(nextLabel, nextRole, id);
        }
      });

      return {
        code: sanitizeCodeRow(
          db.prepare("SELECT * FROM access_codes WHERE id = ?").get(id),
        ),
        revokedSessions: !nextActive || rotated,
      };
    },
    deleteCode(id, currentCodeId) {
      const existing = db
        .prepare("SELECT * FROM access_codes WHERE id = ?")
        .get(id);
      if (!existing) throw httpError(404, "Không tìm thấy mã truy cập.");
      if (id === currentCodeId) {
        throw httpError(400, "Không thể xóa mã bạn đang đăng nhập.");
      }
      if (
        existing.role === "admin" &&
        existing.active === 1 &&
        countActiveAdmins(id) === 0
      ) {
        throw httpError(
          400,
          "Phải giữ lại ít nhất một mã quản trị viên đang hoạt động.",
        );
      }
      withTransaction(() => {
        db.prepare("DELETE FROM sessions WHERE code_id = ?").run(id);
        db.prepare("DELETE FROM access_codes WHERE id = ?").run(id);
      });
      return true;
    },
    resetAdminCode(newCode) {
      const cleanCode = normalizeAccessInput(newCode);
      const hash = hashCode(cleanCode);
      const hint = maskCode(cleanCode);
      const now = new Date().toISOString();
      withTransaction(() => {
        const existing = db
          .prepare("SELECT id FROM access_codes WHERE id = 'code_admin_1'")
          .get();
        if (existing) {
          db.prepare(
            `UPDATE access_codes
             SET role = 'admin', active = 1, code_hash = ?, code_hint = ?
             WHERE id = 'code_admin_1'`,
          ).run(hash, hint);
        } else {
          db.prepare(
            `INSERT INTO access_codes (id, label, role, code_hash, code_hint, active, created_at)
             VALUES ('code_admin_1', 'Quản trị viên (Mã 1)', 'admin', ?, ?, 1, ?)`,
          ).run(hash, hint, now);
        }
        db.exec("DELETE FROM sessions");
      });
      return { id: "code_admin_1", codeHint: hint };
    },
    createSession({ tokenHash, codeId, label, role, ip, userAgent, ttlMs }) {
      const nowMs = Date.now();
      const now = new Date(nowMs).toISOString();
      const expiresAt = nowMs + ttlMs;
      db.prepare(
        `INSERT INTO sessions (token_hash, code_id, label, role, ip, user_agent, created_at, last_seen_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        tokenHash,
        codeId,
        label,
        role,
        String(ip || "").slice(0, 64),
        String(userAgent || "").slice(0, 200),
        now,
        now,
        expiresAt,
      );
      return { expiresAt };
    },
    getSession(tokenHash) {
      if (!tokenHash) return null;
      const nowMs = Date.now();
      const row = db
        .prepare(
          `SELECT s.token_hash, s.code_id, s.label, s.role, s.ip, s.user_agent,
                  s.created_at, s.last_seen_at, s.expires_at, c.active
           FROM sessions s
           JOIN access_codes c ON c.id = s.code_id
           WHERE s.token_hash = ?`,
        )
        .get(tokenHash);
      if (!row || !row.active || row.expires_at <= nowMs) {
        if (row) {
          db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(
            tokenHash,
          );
        }
        return null;
      }
      const now = new Date(nowMs).toISOString();
      db.prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?").run(
        now,
        tokenHash,
      );
      return {
        tokenHash: row.token_hash,
        codeId: row.code_id,
        label: row.label,
        role: row.role,
        ip: row.ip,
        userAgent: row.user_agent,
        createdAt: row.created_at,
        lastSeenAt: now,
        expiresAt: row.expires_at,
      };
    },
    deleteSession(tokenHash) {
      if (!tokenHash) return;
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    },
    deleteOtherSessions(currentTokenHash) {
      const result = db
        .prepare("DELETE FROM sessions WHERE token_hash != ?")
        .run(currentTokenHash);
      return Number(result.changes || 0);
    },
    listSessions(currentTokenHash) {
      const nowMs = Date.now();
      return db
        .prepare(
          `SELECT token_hash, code_id, label, role, ip, user_agent, created_at, last_seen_at, expires_at
           FROM sessions
           WHERE expires_at > ?
           ORDER BY last_seen_at DESC`,
        )
        .all(nowMs)
        .map((row) => ({
          id: row.token_hash.slice(0, 12),
          codeId: row.code_id,
          label: row.label,
          role: row.role,
          ip: row.ip || "",
          userAgent: row.user_agent || "",
          createdAt: row.created_at,
          lastSeenAt: row.last_seen_at,
          expiresAt: row.expires_at,
          current: row.token_hash === currentTokenHash,
        }));
    },
    purgeExpiredSessions() {
      const result = db
        .prepare("DELETE FROM sessions WHERE expires_at <= ?")
        .run(Date.now());
      return Number(result.changes || 0);
    },
    logAudit({ actorCodeId = null, actorLabel = "", action, detail = "", ip = "" }) {
      db.prepare(
        `INSERT INTO audit_logs (at, actor_code_id, actor_label, action, detail, ip)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        new Date().toISOString(),
        actorCodeId,
        String(actorLabel || "").slice(0, 80),
        String(action || "").slice(0, 64),
        String(detail || "").slice(0, 300),
        String(ip || "").slice(0, 64),
      );
      // Keep audit log bounded to the latest 5000 entries.
      db.exec(
        "DELETE FROM audit_logs WHERE id <= (SELECT MAX(id) - 5000 FROM audit_logs)",
      );
    },
    listAudit(limit = 100) {
      const safeLimit = Math.max(1, Math.min(200, Number(limit) || 100));
      return db
        .prepare(
          `SELECT id, at, actor_code_id AS actorCodeId, actor_label AS actorLabel,
                  action, detail, ip
           FROM audit_logs
           ORDER BY id DESC
           LIMIT ?`,
        )
        .all(safeLimit);
    },
    getOverviewStats() {
      const patientRows = db.prepare("SELECT id, data FROM patients").all();
      let samplePatients = 0;
      let totalNotes = 0;
      for (const row of patientRows) {
        if (isSamplePatient({ id: row.id })) samplePatients += 1;
        const parsed = JSON.parse(row.data);
        totalNotes += Array.isArray(parsed.notes) ? parsed.notes.length : 0;
      }
      const totalPatients = patientRows.length;
      const realPatients = totalPatients - samplePatients;
      const activeSessions = db
        .prepare("SELECT COUNT(*) AS count FROM sessions WHERE expires_at > ?")
        .get(Date.now()).count;
      const activeCodes = db
        .prepare("SELECT COUNT(*) AS count FROM access_codes WHERE active = 1")
        .get().count;
      let dbSizeBytes = 0;
      if (config.dbPath !== ":memory:") {
        try {
          dbSizeBytes = statSync(config.dbPath).size;
        } catch {
          dbSizeBytes = 0;
        }
      }
      return {
        totalPatients,
        realPatients,
        samplePatients,
        totalNotes,
        activeSessions,
        activeCodes,
        dbSizeBytes,
        dataVersion: Number(getMeta("data_version") || "1"),
      };
    },
    getAiConfigRaw() {
      let stored = {};
      const raw = getMeta("ai_config");
      if (raw) {
        try {
          stored = JSON.parse(raw) || {};
        } catch {
          stored = {};
        }
      }
      return {
        baseUrl: String(stored.baseUrl ?? process.env.AI_BASE_URL ?? "").trim(),
        apiKey: String(stored.apiKey ?? process.env.AI_API_KEY ?? "").trim(),
        model: String(stored.model ?? process.env.AI_MODEL ?? "").trim(),
        systemNote: String(stored.systemNote ?? "").trim(),
      };
    },
    getAiConfigPublic() {
      const cfg = this.getAiConfigRaw();
      return {
        configured: Boolean(cfg.baseUrl && cfg.apiKey && cfg.model),
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        hasApiKey: Boolean(cfg.apiKey),
        apiKeyHint: cfg.apiKey ? maskCode(cfg.apiKey) : "",
        systemNote: cfg.systemNote,
      };
    },
    saveAiConfig(patch = {}) {
      const current = this.getAiConfigRaw();
      const baseUrl =
        patch.baseUrl !== undefined
          ? String(patch.baseUrl).trim().replace(/\/+$/, "")
          : current.baseUrl;
      if (baseUrl) {
        let parsed;
        try {
          parsed = new URL(baseUrl);
        } catch {
          throw httpError(400, "Base URL không hợp lệ (cần bắt đầu bằng http:// hoặc https://).");
        }
        if (!["http:", "https:"].includes(parsed.protocol)) {
          throw httpError(400, "Base URL chỉ hỗ trợ http:// hoặc https://.");
        }
      }
      const model =
        patch.model !== undefined ? String(patch.model).trim() : current.model;
      if (model.length > 120) {
        throw httpError(400, "Tên model tối đa 120 ký tự.");
      }
      const systemNote =
        patch.systemNote !== undefined
          ? String(patch.systemNote).trim().slice(0, 2000)
          : current.systemNote;
      let apiKey = current.apiKey;
      if (patch.clearApiKey) {
        apiKey = "";
      } else if (
        patch.apiKey !== undefined &&
        String(patch.apiKey).trim() !== ""
      ) {
        apiKey = String(patch.apiKey).trim();
      }
      setMeta(
        "ai_config",
        JSON.stringify({ baseUrl, apiKey, model, systemNote }),
      );
      return this.getAiConfigPublic();
    },
  };
}
