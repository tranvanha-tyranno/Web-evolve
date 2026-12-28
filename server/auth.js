import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const KEY_LEN = 64;
const HOST_COOKIE = "__Host-evolve_session";
const PLAIN_COOKIE = "evolve_session";

export function hashCode(code) {
  const salt = randomBytes(16);
  const derived = scryptSync(String(code), salt, KEY_LEN, SCRYPT_PARAMS);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export function verifyCode(code, storedHash) {
  if (typeof code !== "string" || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1], "hex");
  const expected = Buffer.from(parts[2], "hex");
  if (salt.length === 0 || expected.length !== KEY_LEN) return false;
  const actual = scryptSync(code, salt, KEY_LEN, SCRYPT_PARAMS);
  return timingSafeEqual(actual, expected);
}

const DUMMY_HASH = hashCode("evolve-dummy-timing-guard");
export function verifyDummy(code) {
  return verifyCode(String(code ?? ""), DUMMY_HASH);
}

export function maskCode(code) {
  const s = String(code ?? "").trim();
  if (s.length <= 4) return "••••";
  if (s.length <= 6) return `${s.slice(0, 1)}${"•".repeat(s.length - 2)}${s.slice(-1)}`;
  return `${s.slice(0, 2)}${"•".repeat(Math.min(6, s.length - 4))}${s.slice(-2)}`;
}

export function generateToken() {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token) {
  return createHash("sha256").update(String(token)).digest("hex");
}

export function parseCookies(header) {
  const out = Object.create(null);
  if (!header) return out;
  for (const chunk of String(header).split(";")) {
    const idx = chunk.indexOf("=");
    if (idx <= 0) continue;
    const key = chunk.slice(0, idx).trim();
    const val = chunk.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function isSecureRequest(req, config) {
  if (config.cookieSecure === "true") return true;
  if (config.cookieSecure === "false") return false;
  if (req.socket?.encrypted) return true;
  if (config.trustProxy) {
    const proto = String(req.headers["x-forwarded-proto"] || "")
      .split(",")[0]
      .trim()
      .toLowerCase();
    return proto === "https";
  }
  return false;
}

export function readSessionToken(req) {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[HOST_COOKIE] || cookies[PLAIN_COOKIE] || null;
}

function appendSetCookie(res, value) {
  const prev = res.getHeader("Set-Cookie");
  if (!prev) res.setHeader("Set-Cookie", [value]);
  else if (Array.isArray(prev)) res.setHeader("Set-Cookie", [...prev, value]);
  else res.setHeader("Set-Cookie", [String(prev), value]);
}

export function setSessionCookie(res, token, { secure, maxAge }) {
  const name = secure ? HOST_COOKIE : PLAIN_COOKIE;
  const attrs = [
    `${name}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAge))}`,
  ];
  if (secure) attrs.push("Secure");
  appendSetCookie(res, attrs.join("; "));
}

export function clearSessionCookies(res) {
  appendSetCookie(
    res,
    `${HOST_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0`,
  );
  appendSetCookie(
    res,
    `${PLAIN_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  );
}

export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  maxAttempts = 10,
} = {}) {
  const hits = new Map();

  function prune(now) {
    for (const [ip, list] of hits.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) hits.delete(ip);
      else hits.set(ip, fresh);
    }
  }

  return {
    check(ip) {
      const now = Date.now();
      if (hits.size > 200) prune(now);
      const list = (hits.get(ip) || []).filter((ts) => now - ts < windowMs);
      if (list.length === 0) {
        hits.delete(ip);
        return { allowed: true, retryAfterSec: 0 };
      }
      hits.set(ip, list);
      if (list.length >= maxAttempts) {
        const retryAfterSec = Math.max(
          1,
          Math.ceil((windowMs - (now - list[0])) / 1000),
        );
        return { allowed: false, retryAfterSec };
      }
      return { allowed: true, retryAfterSec: 0 };
    },
    recordFailure(ip) {
      const now = Date.now();
      const list = (hits.get(ip) || []).filter((ts) => now - ts < windowMs);
      list.push(now);
      hits.set(ip, list);
    },
    reset(ip) {
      hits.delete(ip);
    },
  };
}
