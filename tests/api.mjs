import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../server/index.js";

async function startTempServer(overrides = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "evolve-api-"));
  const dbPath = path.join(dir, "test.db");
  const app = createAppServer({
    port: 0,
    host: "127.0.0.1",
    dbPath,
    staticDir: "",
    cookieSecure: "false",
    adminAccessCode: "nguyentanbao",
    ...overrides,
  });
  const addr = await app.listen();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    app,
    baseUrl,
    dbPath,
    async cleanup() {
      await app.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

function cookieFrom(res) {
  const list = res.headers.getSetCookie?.() || [];
  const match = list.find(
    (c) =>
      (c.startsWith("evolve_session=") || c.startsWith("__Host-evolve_session=")) &&
      !c.includes("Max-Age=0"),
  );
  return match ? match.split(";")[0] : "";
}

test("API health, auth, CSRF, persistence, optimistic concurrency, RBAC, admin CRUD, audit, and logout", async (t) => {
  const ctx = await startTempServer({ rateLimitMaxAttempts: 5 });
  t.after(() => ctx.cleanup());

  const req = async (pathname, opts = {}) => {
    const res = await fetch(`${ctx.baseUrl}${pathname}`, {
      ...opts,
      headers: {
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(opts.headers || {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { res, json };
  };

  // Health check
  {
    const { res, json } = await req("/api/health");
    assert.equal(res.status, 200);
    assert.deepEqual(json, { ok: true, db: "ok" });
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
  }

  // Unauthenticated access blocked
  {
    const r1 = await req("/api/data");
    assert.equal(r1.res.status, 401);
    const r2 = await req("/api/admin/overview");
    assert.equal(r2.res.status, 401);
    const r3 = await req("/api/auth/me");
    assert.equal(r3.res.status, 200);
    assert.equal(r3.json.authenticated, false);
  }

  // Cross-site Fetch Metadata rejected
  {
    const { res } = await req("/api/auth/login", {
      method: "POST",
      headers: { "Sec-Fetch-Site": "cross-site" },
      body: { code: "nguyentanbao" },
    });
    assert.equal(res.status, 403);
  }

  // Wrong code -> 401
  {
    const { res } = await req("/api/auth/login", {
      method: "POST",
      body: { code: "wrong-code" },
    });
    assert.equal(res.status, 401);
  }

  // Login with seeded admin code 1: nguyentanbao
  let adminCookie = "";
  {
    const { res, json } = await req("/api/auth/login", {
      method: "POST",
      body: { code: "nguyentanbao" },
    });
    assert.equal(res.status, 200);
    assert.equal(json.authenticated, true);
    assert.equal(json.user.role, "admin");
    const rawSet = res.headers.getSetCookie().join(" | ");
    assert.match(rawSet, /HttpOnly/i);
    assert.match(rawSet, /SameSite=Lax/i);
    adminCookie = cookieFrom(res);
    assert(adminCookie);
  }

  // GET /api/data + PUT /api/data + conflict 409
  const initialData = await req("/api/data", {
    headers: { Cookie: adminCookie },
  });
  assert.equal(initialData.res.status, 200);
  const v1 = initialData.json.version;
  assert.equal(initialData.json.data.patients.length, 2);

  const modified = structuredClone(initialData.json.data);
  modified.patients[0].goals = "Cập nhật kiểm thử SQLite";
  const saveOk = await req("/api/data", {
    method: "PUT",
    headers: { Cookie: adminCookie },
    body: { version: v1, data: modified },
  });
  assert.equal(saveOk.res.status, 200);
  assert.equal(saveOk.json.version, v1 + 1);

  const saveStale = await req("/api/data", {
    method: "PUT",
    headers: { Cookie: adminCookie },
    body: { version: v1, data: modified },
  });
  assert.equal(saveStale.res.status, 409);

  // Admin creates a physio access code
  const createStaff = await req("/api/admin/codes", {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: { label: "KTV Lan", role: "physio", code: "physio123" },
  });
  assert.equal(createStaff.res.status, 201);
  const staffId = createStaff.json.code.id;
  assert.equal(createStaff.json.code.codeHash, undefined);

  // Prevent locking or deleting last active admin (and self)
  const selfLock = await req("/api/admin/codes/code_admin_1", {
    method: "PATCH",
    headers: { Cookie: adminCookie },
    body: { active: false },
  });
  assert.equal(selfLock.res.status, 400);
  const selfDelete = await req("/api/admin/codes/code_admin_1", {
    method: "DELETE",
    headers: { Cookie: adminCookie },
  });
  assert.equal(selfDelete.res.status, 400);

  // Login as physio -> can read/write data, forbidden from admin & patient delete
  const staffLogin = await req("/api/auth/login", {
    method: "POST",
    body: { code: "physio123" },
  });
  assert.equal(staffLogin.res.status, 200);
  assert.equal(staffLogin.json.user.role, "physio");
  const staffCookie = cookieFrom(staffLogin.res);

  await t.test('Shared documents: admin writes, authenticated downloads, no patient changes', async () => {
    const path = '/api/documents';
    const docs = (Cookie, method='GET', suffix='', body) => fetch(ctx.baseUrl + path + suffix, {method, headers:{Cookie}, body});
    assert.equal((await docs('')).status,401);
    const form = new FormData();
    form.set('title','Tài liệu gối');
    assert.equal((await docs(staffCookie,'POST','',form)).status,403);
    assert.equal((await docs(adminCookie,'POST','',form)).status,400);
    form.set('url','file:///not-a-reference');
    assert.equal((await docs(adminCookie,'POST','',form)).status,400);
    form.delete('url');
    form.set('file',new Blob(['hello']),'test.html');
    assert.equal((await docs(adminCookie,'POST','',form)).status,400);
    form.set('file',new Blob([new Uint8Array(25*1024*1024+1)]),'test.txt');
    assert.equal((await docs(adminCookie,'POST','',form)).status,413);
    form.set('file',new Blob(['tham khảo']),'Gối.txt');
    const created=await docs(adminCookie,'POST','',form);
    assert.equal(created.status,201);
    const {documents:[item]}=await (await docs(staffCookie)).json();
    assert.equal(item.filename,'Gối.txt');
    assert.equal(item.file,undefined);
    const suffix='/'+item.id;
    form.delete('file');
    form.set('title','Đã sửa');
    assert.equal((await docs(staffCookie,'PUT',suffix,form)).status,403);
    assert.equal((await docs(adminCookie,'PUT',suffix,form)).status,200);
    assert.equal((await docs('','GET',suffix+'/file')).status,401);
    const file=await docs(staffCookie,'GET',suffix+'/file');
    assert.match(file.headers.get('content-disposition'),/^attachment/);
    assert.equal(await file.text(),'tham khảo');
    assert.equal((await docs(staffCookie,'DELETE',suffix)).status,403);
    form.set('removeFile','on');
    form.set('note','Nội dung ghi chú');
    assert.equal((await docs(adminCookie,'PUT',suffix,form)).status,200);
    assert.equal((await docs(adminCookie,'GET',suffix+'/file')).status,404);
    assert.equal((await docs(adminCookie,'DELETE',suffix)).status,200);
    assert.deepEqual((await (await docs(staffCookie)).json()).documents,[]);
  });

  const staffData = await req("/api/data", {
    headers: { Cookie: staffCookie },
  });
  assert.equal(staffData.res.status, 200);
  assert.equal(staffData.json.data.patients[0].goals, "Cập nhật kiểm thử SQLite");

  const staffAdmin = await req("/api/admin/overview", {
    headers: { Cookie: staffCookie },
  });
  assert.equal(staffAdmin.res.status, 403);

  const staffDelete = await req("/api/patients/EV-DEMO", {
    method: "DELETE",
    headers: { Cookie: staffCookie },
  });
  assert.equal(staffDelete.res.status, 403);

  // Admin rotates staff code -> old staff session immediately revoked
  const rotate = await req(`/api/admin/codes/${staffId}`, {
    method: "PATCH",
    headers: { Cookie: adminCookie },
    body: { code: "physio999" },
  });
  assert.equal(rotate.res.status, 200);
  assert.equal(rotate.json.revokedSessions, true);
  const staffAfterRotate = await req("/api/data", {
    headers: { Cookie: staffCookie },
  });
  assert.equal(staffAfterRotate.res.status, 401);

  // Admin deletes staff code
  const delStaff = await req(`/api/admin/codes/${staffId}`, {
    method: "DELETE",
    headers: { Cookie: adminCookie },
  });
  assert.equal(delStaff.res.status, 200);

  // Admin deletes 1 sample patient, cannot delete the last remaining patient
  const del1 = await req("/api/patients/EV-DEMO", {
    method: "DELETE",
    headers: { Cookie: adminCookie },
  });
  assert.equal(del1.res.status, 200);
  assert.equal(del1.json.data.patients.length, 1);

  const delLast = await req("/api/patients/EV-DEMO-FOOTBALL", {
    method: "DELETE",
    headers: { Cookie: adminCookie },
  });
  assert.equal(delLast.res.status, 400);

  // Audit log captured events
  const audit = await req("/api/admin/audit?limit=50", {
    headers: { Cookie: adminCookie },
  });
  assert.equal(audit.res.status, 200);
  const actions = audit.json.logs.map((l) => l.action);
  for (const expected of [
    "login_failed",
    "login",
    "code_create",
    "code_update",
    "code_delete",
    "delete_patient",
  ]) {
    assert(actions.includes(expected), `missing audit action ${expected}`);
  }

  // Logout clears site data & invalidates session
  const logout = await req("/api/auth/logout", {
    method: "POST",
    headers: { Cookie: adminCookie },
  });
  assert.equal(logout.res.status, 200);
  assert.match(
    logout.res.headers.get("clear-site-data") || "",
    /"cookies".*"storage".*"cache"/,
  );
  const afterLogout = await req("/api/data", {
    headers: { Cookie: adminCookie },
  });
  assert.equal(afterLogout.res.status, 401);

  // Rate limit triggers 429 after max failed attempts
  let saw429 = false;
  for (let i = 0; i < 6; i++) {
    const r = await req("/api/auth/login", {
      method: "POST",
      body: { code: `bad-${i}` },
    });
    if (r.res.status === 429) {
      saw429 = true;
      break;
    }
  }
  assert(saw429, "expected 429 rate limit response");

  // Data persists across DB reopen
  await ctx.app.close();
  const reopened = createAppServer({
    port: 0,
    host: "127.0.0.1",
    dbPath: ctx.dbPath,
    staticDir: "",
    cookieSecure: "false",
  });
  try {
    const persisted = reopened.db.getData();
    assert.equal(persisted.data.patients.length, 1);
    assert.equal(persisted.data.patients[0].id, "EV-DEMO-FOOTBALL");
  } finally {
    await reopened.close();
  }
});
