const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join("; ");

export function applySecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), geolocation=(), microphone=()",
  );
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", CSP);
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function enforceCsrfAndFetchMetadata(req, res, config) {
  res.setHeader("Vary", "Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site");
  if (!MUTATING.has(req.method)) return true;

  const site = String(req.headers["sec-fetch-site"] || "").toLowerCase();
  if (site && site !== "same-origin" && site !== "none") {
    res.statusCode = 403;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Yêu cầu bị từ chối (cross-site)." }));
    return false;
  }

  const origin = req.headers.origin;
  if (origin) {
    let originHost = "";
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      originHost = "";
    }
    const forwardedHost = config.trustProxy
      ? String(req.headers["x-forwarded-host"] || "")
          .split(",")[0]
          .trim()
      : "";
    const reqHost = String(forwardedHost || req.headers.host || "").toLowerCase();
    if (!originHost || !reqHost || originHost !== reqHost) {
      res.statusCode = 403;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Nguồn yêu cầu không hợp lệ." }));
      return false;
    }
  }

  return true;
}

export function getClientIp(req, config) {
  if (config.trustProxy) {
    const xff = req.headers["x-forwarded-for"];
    if (xff) {
      const first = String(xff).split(",")[0].trim();
      if (first) return first;
    }
    const real = req.headers["x-real-ip"];
    if (real) return String(real).trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

export function readJsonBody(req, maxBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    const fail = (status, message) => {
      if (settled) return;
      settled = true;
      const err = new Error(message);
      err.status = status;
      reject(err);
    };

    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        fail(413, "Dữ liệu gửi lên vượt quá dung lượng cho phép.");
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error("Nội dung JSON không hợp lệ.");
        err.status = 400;
        reject(err);
      }
    });

    req.on("error", (err) => {
      if (!settled) {
        settled = true;
        err.status = 400;
        reject(err);
      }
    });
  });
}
