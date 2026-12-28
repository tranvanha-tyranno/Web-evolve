import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import {
  generateToken,
  hashToken,
  isSecureRequest,
  readSessionToken,
  setSessionCookie,
  clearSessionCookies,
  createRateLimiter,
} from "./auth.js";
import {
  applySecurityHeaders,
  enforceCsrfAndFetchMetadata,
  getClientIp,
  readJsonBody,
} from "./security.js";
import { createMcpHandler } from "./mcp.js";
import { readDocument } from './documents.js';
import { runAiChat, testAiConnection } from "./ai.js";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
};

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function safeDecode(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

async function serveStatic(res, staticDir, pathname) {
  const root = path.resolve(staticDir);
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const candidate = path.resolve(root, rel);
  if (candidate !== root && !candidate.startsWith(root + path.sep)) {
    res.statusCode = 403;
    res.end("Forbidden");
    return;
  }
  let target = candidate;
  try {
    const info = await stat(target);
    if (info.isDirectory()) target = path.join(target, "index.html");
  } catch {
    res.statusCode = 404;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("Not found");
    return;
  }
  try {
    const body = await readFile(target);
    const ext = path.extname(target).toLowerCase();
    res.statusCode = 200;
    res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
    if (ext === ".html") {
      res.setHeader("Cache-Control", "no-cache");
    } else if (ext === ".woff2") {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else {
      res.setHeader("Cache-Control", "public, max-age=3600");
    }
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end("Not found");
  }
}

export function createRequestHandler({ db, config }) {
  const limiter = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxAttempts: config.rateLimitMaxAttempts,
  });
  const mcp = createMcpHandler({ db });

  function extractBearerOrKey(req) {
    const auth = String(req.headers.authorization || "").trim();
    if (/^bearer\s+/i.test(auth)) return auth.replace(/^bearer\s+/i, "").trim();
    const apiKey = String(req.headers["x-api-key"] || "").trim();
    return apiKey || "";
  }

  function getAuthSession(req) {
    const token = readSessionToken(req);
    if (!token) return null;
    return db.getSession(hashToken(token));
  }

  function requireAuth(req, res) {
    const session = getAuthSession(req);
    if (!session) {
      sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      return null;
    }
    return session;
  }

  function requireAdmin(req, res) {
    const session = requireAuth(req, res);
    if (!session) return null;
    if (session.role !== "admin") {
      sendJson(res, 403, { error: "Chỉ quản trị viên mới có quyền thực hiện." });
      return null;
    }
    return session;
  }

  return async function handler(req, res) {
    applySecurityHeaders(res);

    let url;
    try {
      url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    } catch {
      sendJson(res, 400, { error: "Đường dẫn không hợp lệ." });
      return;
    }

    const { pathname } = url;
    const method = req.method || "GET";
    const ip = getClientIp(req, config);

    if (pathname === "/mcp") {
      res.setHeader("Cache-Control", "no-store");
      if (method === "GET") {
        res.statusCode = 405;
        res.setHeader("Allow", "POST, DELETE");
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: null,
            error: {
              code: -32000,
              message: "Use POST /mcp for stateless Streamable HTTP MCP requests.",
            },
          }),
        );
        return;
      }
      if (method === "DELETE") {
        sendJson(res, 200, { ok: true });
        return;
      }
      if (method !== "POST") {
        res.statusCode = 405;
        res.setHeader("Allow", "POST, DELETE");
        res.end();
        return;
      }

      const tokenCode = extractBearerOrKey(req);
      let actor = null;
      if (tokenCode) {
        const check = limiter.check(ip);
        if (!check.allowed) {
          res.setHeader("Retry-After", String(check.retryAfterSec));
          sendJson(res, 429, {
            jsonrpc: "2.0",
            id: null,
            error: {
              code: -32000,
              message: `Thử sai quá nhiều lần. Vui lòng thử lại sau ${check.retryAfterSec} giây.`,
            },
          });
          return;
        }
        const user = db.authenticateCode(tokenCode);
        if (!user) {
          limiter.recordFailure(ip);
          db.logAudit({
            action: "mcp_auth_failed",
            detail: "Xác thực MCP thất bại",
            ip,
          });
          res.setHeader("WWW-Authenticate", 'Bearer realm="evolve-mcp"');
          sendJson(res, 401, {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32001, message: "Mã truy cập MCP không hợp lệ." },
          });
          return;
        }
        limiter.reset(ip);
        actor = {
          codeId: user.id,
          label: `${user.label} (MCP)`,
          role: user.role,
          ip,
        };
      } else {
        if (!enforceCsrfAndFetchMetadata(req, res, config)) return;
        const session = getAuthSession(req);
        if (!session) {
          res.setHeader("WWW-Authenticate", 'Bearer realm="evolve-mcp"');
          sendJson(res, 401, {
            jsonrpc: "2.0",
            id: null,
            error: {
              code: -32001,
              message: "Thiếu Authorization: Bearer <access_code> hoặc phiên đăng nhập.",
            },
          });
          return;
        }
        actor = {
          codeId: session.codeId,
          label: `${session.label} (MCP)`,
          role: session.role,
          ip,
        };
      }

      try {
        const body = await readJsonBody(req, config.maxBodyBytes);
        if (Array.isArray(body)) {
          const responses = body
            .map((item) => mcp.handleMessage(item, actor))
            .filter(Boolean);
          if (!responses.length) {
            res.statusCode = 202;
            res.end();
            return;
          }
          sendJson(res, 200, responses);
          return;
        }
        const response = mcp.handleMessage(body, actor);
        if (!response) {
          res.statusCode = 202;
          res.end();
          return;
        }
        sendJson(res, 200, response);
      } catch (err) {
        const status = Number.isInteger(err?.status) ? err.status : 500;
        sendJson(res, status, {
          jsonrpc: "2.0",
          id: null,
          error: {
            code: status === 400 ? -32700 : -32000,
            message:
              status >= 500
                ? "Lỗi máy chủ MCP nội bộ."
                : err.message,
          },
        });
      }
      return;
    }

    if (!pathname.startsWith("/api/")) {
      if (config.staticDir && (method === "GET" || method === "HEAD")) {
        await serveStatic(res, config.staticDir, pathname);
        return;
      }
      sendJson(res, 404, { error: "Không tìm thấy." });
      return;
    }

    res.setHeader("Cache-Control", "no-store");

    if (!enforceCsrfAndFetchMetadata(req, res, config)) return;

    try {
      const documentPath = /^\/api\/documents(?:\/([a-f0-9-]+)(\/file)?)?$/.exec(pathname);
      if (documentPath) {
        const [, id, file] = documentPath;
        if (method === 'GET') {
          if (!requireAuth(req, res)) return;
          if (!id) return sendJson(res, 200, {documents: db.documents.list()});
          if (file) {
            const item = db.documents.file(id);
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(item.filename).replace(/['()*]/g, c=>'%'+c.charCodeAt(0).toString(16))}`);
            return res.end(item.file);
          }
        } else if (!file && (id ? ['PUT','DELETE'].includes(method) : method === 'POST')) {
          const session = requireAdmin(req,res);
          if (!session) return;
          let key = id;
          if (method === 'DELETE') db.documents.delete(id);
          else {
            const document = await readDocument(req);
            if (!requireAdmin(req,res)) return;
            key = db.documents.save(id, document);
          }
          db.logAudit({action:`document_${method.toLowerCase()}`,actorCodeId:session.codeId,actorLabel:session.label,detail:key,ip});
          return sendJson(res, method==='POST'?201:200, {id:key});
        }
        return sendJson(res,405,{error:'Thao tác không được hỗ trợ.'});
      }
      // Public health check
      if (method === "GET" && pathname === "/api/health") {
        db.ping();
        sendJson(res, 200, { ok: true, db: "ok" });
        return;
      }

      // Auth status
      if (method === "GET" && pathname === "/api/auth/me") {
        const session = getAuthSession(req);
        if (!session) {
          sendJson(res, 200, { authenticated: false, user: null });
          return;
        }
        sendJson(res, 200, {
          authenticated: true,
          user: {
            codeId: session.codeId,
            label: session.label,
            role: session.role,
          },
        });
        return;
      }

      // Login
      if (method === "POST" && pathname === "/api/auth/login") {
        const check = limiter.check(ip);
        if (!check.allowed) {
          res.setHeader("Retry-After", String(check.retryAfterSec));
          sendJson(res, 429, {
            error: `Thử sai quá nhiều lần. Vui lòng thử lại sau ${check.retryAfterSec} giây.`,
          });
          return;
        }
        const body = await readJsonBody(req, 16 * 1024);
        const code = String(body?.code ?? "").trim();
        const user = db.authenticateCode(code);
        if (!user) {
          limiter.recordFailure(ip);
          db.logAudit({
            action: "login_failed",
            detail: "Đăng nhập thất bại",
            ip,
          });
          sendJson(res, 401, { error: "Mã truy cập không đúng hoặc đã bị khóa." });
          return;
        }
        limiter.reset(ip);
        const token = generateToken();
        const tokenHash = hashToken(token);
        const ttlMs = config.sessionTtlHours * 60 * 60 * 1000;
        db.createSession({
          tokenHash,
          codeId: user.id,
          label: user.label,
          role: user.role,
          ip,
          userAgent: req.headers["user-agent"] || "",
          ttlMs,
        });
        db.logAudit({
          actorCodeId: user.id,
          actorLabel: user.label,
          action: "login",
          detail: `Đăng nhập (${user.role})`,
          ip,
        });
        setSessionCookie(res, token, {
          secure: isSecureRequest(req, config),
          maxAge: ttlMs / 1000,
        });
        sendJson(res, 200, {
          authenticated: true,
          user: { codeId: user.id, label: user.label, role: user.role },
        });
        return;
      }

      // Logout
      if (method === "POST" && pathname === "/api/auth/logout") {
        const token = readSessionToken(req);
        if (token) {
          const tokenHash = hashToken(token);
          const session = db.getSession(tokenHash);
          db.deleteSession(tokenHash);
          if (session) {
            db.logAudit({
              actorCodeId: session.codeId,
              actorLabel: session.label,
              action: "logout",
              detail: "Đăng xuất",
              ip,
            });
          }
        }
        clearSessionCookies(res);
        res.setHeader("Clear-Site-Data", '"cookies", "storage", "cache"');
        sendJson(res, 200, { ok: true });
        return;
      }

      // Clinic data read
      if (method === "GET" && pathname === "/api/data") {
        const session = requireAuth(req, res);
        if (!session) return;
        sendJson(res, 200, db.getData());
        return;
      }

      // Clinic data save
      if (method === "PUT" && pathname === "/api/data") {
        const session = requireAuth(req, res);
        if (!session) return;
        const body = await readJsonBody(req, config.maxBodyBytes);
        const result = db.saveData(body?.version, body?.data);
        sendJson(res, 200, result);
        return;
      }

      // Clinic data restore (admin only)
      if (method === "POST" && pathname === "/api/data/restore") {
        const session = requireAdmin(req, res);
        if (!session) return;
        const body = await readJsonBody(req, config.maxBodyBytes);
        const raw = body && typeof body === "object" && body.data ? body.data : body;
        const result = db.restoreData(raw);
        db.logAudit({
          actorCodeId: session.codeId,
          actorLabel: session.label,
          action: "restore_data",
          detail: `Khôi phục ${result.data.patients.length} hồ sơ`,
          ip,
        });
        sendJson(res, 200, result);
        return;
      }

      // Delete patient (admin only)
      if (method === "DELETE" && pathname.startsWith("/api/patients/")) {
        const session = requireAdmin(req, res);
        if (!session) return;
        const id = safeDecode(pathname.slice("/api/patients/".length));
        if (!id || id.includes("/")) {
          sendJson(res, 400, { error: "Mã hồ sơ không hợp lệ." });
          return;
        }
        const result = db.deletePatient(id);
        db.logAudit({
          actorCodeId: session.codeId,
          actorLabel: session.label,
          action: "delete_patient",
          detail: `Xóa hồ sơ ${id}`,
          ip,
        });
        sendJson(res, 200, result);
        return;
      }

      // AI chat status & execution (authenticated)
      if (method === "GET" && pathname === "/api/ai/status") {
        const session = requireAuth(req, res);
        if (!session) return;
        const pub = db.getAiConfigPublic();
        sendJson(res, 200, { configured: pub.configured, model: pub.model });
        return;
      }
      if (method === "POST" && pathname === "/api/ai/chat") {
        const session = requireAuth(req, res);
        if (!session) return;
        const body = await readJsonBody(req, 512 * 1024);
        const result = await runAiChat({
          db,
          mcp,
          aiConfig: db.getAiConfigRaw(),
          messages: body?.messages,
          currentPatientId: body?.currentPatientId,
          actor: {
            codeId: session.codeId,
            label: session.label,
            role: session.role,
            ip,
          },
        });
        sendJson(res, 200, result);
        return;
      }

      // Admin AI config
      if (method === "GET" && pathname === "/api/admin/ai-config") {
        const session = requireAdmin(req, res);
        if (!session) return;
        sendJson(res, 200, db.getAiConfigPublic());
        return;
      }
      if (method === "PUT" && pathname === "/api/admin/ai-config") {
        const session = requireAdmin(req, res);
        if (!session) return;
        const body = await readJsonBody(req, 32 * 1024);
        const updated = db.saveAiConfig(body || {});
        db.logAudit({
          actorCodeId: session.codeId,
          actorLabel: session.label,
          action: "ai_config_update",
          detail: updated.configured
            ? `Cập nhật cấu hình AI (${updated.model})`
            : "Cập nhật cấu hình AI (chưa đầy đủ)",
          ip,
        });
        sendJson(res, 200, updated);
        return;
      }
      if (method === "POST" && pathname === "/api/admin/ai-config/test") {
        const session = requireAdmin(req, res);
        if (!session) return;
        const body = await readJsonBody(req, 32 * 1024);
        const stored = db.getAiConfigRaw();
        const candidate = {
          baseUrl:
            body?.baseUrl !== undefined ? String(body.baseUrl).trim() : stored.baseUrl,
          apiKey:
            body?.apiKey !== undefined && String(body.apiKey).trim() !== ""
              ? String(body.apiKey).trim()
              : stored.apiKey,
          model:
            body?.model !== undefined ? String(body.model).trim() : stored.model,
        };
        const result = await testAiConnection(candidate);
        sendJson(res, 200, result);
        return;
      }

      // Admin overview
      if (method === "GET" && pathname === "/api/admin/overview") {
        const session = requireAdmin(req, res);
        if (!session) return;
        sendJson(res, 200, db.getOverviewStats());
        return;
      }

      // Admin access codes
      if (pathname === "/api/admin/codes" && method === "GET") {
        const session = requireAdmin(req, res);
        if (!session) return;
        sendJson(res, 200, { codes: db.listCodes() });
        return;
      }
      if (pathname === "/api/admin/codes" && method === "POST") {
        const session = requireAdmin(req, res);
        if (!session) return;
        const body = await readJsonBody(req, 16 * 1024);
        const created = db.createCode({
          label: body?.label,
          role: body?.role,
          code: body?.code,
        });
        db.logAudit({
          actorCodeId: session.codeId,
          actorLabel: session.label,
          action: "code_create",
          detail: `Tạo mã "${created.label}" (${created.role})`,
          ip,
        });
        sendJson(res, 201, { code: created });
        return;
      }
      if (pathname.startsWith("/api/admin/codes/")) {
        const id = safeDecode(pathname.slice("/api/admin/codes/".length));
        if (!id || id.includes("/")) {
          sendJson(res, 400, { error: "ID mã truy cập không hợp lệ." });
          return;
        }
        if (method === "PATCH") {
          const session = requireAdmin(req, res);
          if (!session) return;
          const body = await readJsonBody(req, 16 * 1024);
          const result = db.updateCode(id, body || {}, session.codeId);
          db.logAudit({
            actorCodeId: session.codeId,
            actorLabel: session.label,
            action: "code_update",
            detail: `Cập nhật mã "${result.code.label}"${result.revokedSessions ? " (đã thu hồi phiên cũ)" : ""}`,
            ip,
          });
          sendJson(res, 200, result);
          return;
        }
        if (method === "DELETE") {
          const session = requireAdmin(req, res);
          if (!session) return;
          db.deleteCode(id, session.codeId);
          db.logAudit({
            actorCodeId: session.codeId,
            actorLabel: session.label,
            action: "code_delete",
            detail: `Xóa mã ${id}`,
            ip,
          });
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // Admin sessions
      if (method === "GET" && pathname === "/api/admin/sessions") {
        const session = requireAdmin(req, res);
        if (!session) return;
        sendJson(res, 200, { sessions: db.listSessions(session.tokenHash) });
        return;
      }
      if (method === "POST" && pathname === "/api/admin/sessions/revoke-others") {
        const session = requireAdmin(req, res);
        if (!session) return;
        const removed = db.deleteOtherSessions(session.tokenHash);
        db.logAudit({
          actorCodeId: session.codeId,
          actorLabel: session.label,
          action: "sessions_revoke",
          detail: `Đăng xuất ${removed} phiên khác`,
          ip,
        });
        sendJson(res, 200, { ok: true, removed });
        return;
      }

      // Admin audit logs
      if (method === "GET" && pathname === "/api/admin/audit") {
        const session = requireAdmin(req, res);
        if (!session) return;
        const limit = url.searchParams.get("limit") || "100";
        sendJson(res, 200, { logs: db.listAudit(limit) });
        return;
      }

      sendJson(res, 404, { error: "Không tìm thấy đường dẫn API." });
    } catch (err) {
      const status = Number.isInteger(err?.status) ? err.status : 500;
      const payload = {
        error:
          status >= 500
            ? "Lỗi máy chủ nội bộ. Vui lòng thử lại sau."
            : err.message,
      };
      if (err?.version !== undefined) payload.version = err.version;
      if (status >= 500) console.error("[api error]", err);
      sendJson(res, status, payload);
    }
  };
}
