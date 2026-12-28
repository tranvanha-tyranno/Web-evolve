async function request(path, { method = "GET", body, keepalive = false } = {}) {
  const headers = {};
  const init = {
    method,
    credentials: "same-origin",
    headers,
    keepalive,
  };
  if (body instanceof FormData) {
    init.body = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await fetch(path, init);
  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json().catch(() => null);
  }
  if (!response.ok) {
    const err = new Error(
      data?.error || `Yêu cầu thất bại (${response.status}).`,
    );
    err.status = response.status;
    err.payload = data;
    throw err;
  }
  return data;
}

export const authMe = () => request("/api/auth/me");
export const authLogin = (code) =>
  request("/api/auth/login", { method: "POST", body: { code } });
export const authLogout = () =>
  request("/api/auth/logout", { method: "POST" });

export const fetchData = () => request("/api/data");
export const listDocuments = () => request('/api/documents');
export const saveDocument = (id, body) => request(id ? `/api/documents/${id}` : '/api/documents', {method:id?'PUT':'POST',body});
export const deleteDocument = id => request(`/api/documents/${id}`, {method:'DELETE'});
export const saveData = (version, data, { keepalive = false } = {}) =>
  request("/api/data", {
    method: "PUT",
    body: { version, data },
    keepalive,
  });
export const restoreData = (data) =>
  request("/api/data/restore", { method: "POST", body: { data } });
export const deletePatient = (id) =>
  request(`/api/patients/${encodeURIComponent(id)}`, { method: "DELETE" });

export const adminOverview = () => request("/api/admin/overview");
export const adminListCodes = () => request("/api/admin/codes");
export const adminCreateCode = (payload) =>
  request("/api/admin/codes", { method: "POST", body: payload });
export const adminUpdateCode = (id, payload) =>
  request(`/api/admin/codes/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: payload,
  });
export const adminDeleteCode = (id) =>
  request(`/api/admin/codes/${encodeURIComponent(id)}`, { method: "DELETE" });
export const adminListSessions = () => request("/api/admin/sessions");
export const adminRevokeOtherSessions = () =>
  request("/api/admin/sessions/revoke-others", { method: "POST" });
export const adminListAudit = (limit = 100) =>
  request(`/api/admin/audit?limit=${encodeURIComponent(limit)}`);

export const aiStatus = () => request("/api/ai/status");
export const aiChat = (payload) =>
  request("/api/ai/chat", { method: "POST", body: payload });
export const adminGetAiConfig = () => request("/api/admin/ai-config");
export const adminSaveAiConfig = (payload) =>
  request("/api/admin/ai-config", { method: "PUT", body: payload });
export const adminTestAiConfig = (payload) =>
  request("/api/admin/ai-config/test", { method: "POST", body: payload });

// Debounced, serialized sync queue so concurrent edits never race versions.
export function createSyncQueue({
  getVersion,
  setVersion,
  onStatus,
  onUnauthorized,
  onConflict,
  onError,
  debounceMs = 300,
}) {
  let pendingJson = null;
  let timer = null;
  let inFlight = null;
  let pausedForConflict = false;

  async function drain(keepalive = false) {
    if (pausedForConflict || pendingJson === null) return true;
    const snapshot = pendingJson;
    pendingJson = null;
    onStatus?.("saving");
    try {
      const payload = JSON.parse(snapshot);
      const res = await saveData(getVersion(), payload, {
        keepalive: keepalive && snapshot.length < 60_000,
      });
      setVersion(res.version);
      onStatus?.(pendingJson === null ? "saved" : "saving");
      return true;
    } catch (err) {
      if (err?.status === 401) {
        onStatus?.("error");
        onUnauthorized?.(err);
        return false;
      }
      if (err?.status === 409) {
        pausedForConflict = true;
        pendingJson = null;
        onStatus?.("conflict");
        onConflict?.(err);
        return false;
      }
      // Keep latest unsaved snapshot so retry/flush can try again.
      if (pendingJson === null) pendingJson = snapshot;
      onStatus?.("error");
      onError?.(err);
      return false;
    }
  }

  function startFlush(keepalive = false) {
    clearTimeout(timer);
    timer = null;
    if (inFlight) {
      return inFlight.then(() =>
        pendingJson !== null && !pausedForConflict ? startFlush(keepalive) : true,
      );
    }
    if (pendingJson === null || pausedForConflict) return Promise.resolve(true);
    inFlight = drain(keepalive).finally(() => {
      inFlight = null;
    });
    return inFlight.then((ok) =>
      ok && pendingJson !== null && !pausedForConflict
        ? startFlush(keepalive)
        : ok,
    );
  }

  return {
    enqueue(data) {
      if (pausedForConflict) return false;
      pendingJson = JSON.stringify(data);
      clearTimeout(timer);
      timer = setTimeout(() => {
        void startFlush(false);
      }, debounceMs);
      return true;
    },
    flush({ keepalive = false } = {}) {
      return startFlush(keepalive);
    },
    hasPending() {
      return pendingJson !== null || inFlight !== null;
    },
    reset() {
      clearTimeout(timer);
      timer = null;
      pendingJson = null;
      pausedForConflict = false;
      onStatus?.("saved");
    },
    cancel() {
      clearTimeout(timer);
      timer = null;
      pendingJson = null;
    },
  };
}
