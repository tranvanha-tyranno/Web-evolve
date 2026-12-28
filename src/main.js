import "../assets/icons.js";
import { demoData } from "./data/demo.js";
import { createRepository, normalizeData } from "./data/repository.js";
import {
  authMe,
  authLogout,
  fetchData,
  restoreData,
  deletePatient as remoteDeletePatient,
  createSyncQueue,
} from "./data/remote.js";
import { createSession } from "./application/session.js";
import { $, closeModal, toast } from "./ui/dom.js";
import { bindActions } from "./ui/events.js";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Shell } from "./ui/Shell.jsx";
import { Login } from "./ui/Login.jsx";
import { ErrorBoundary } from "./ui/ErrorBoundary.jsx";
import { initTheme } from "./ui/theme.js";
import { patientActions } from "./ui/patients.js";
import { phaseActions } from "./ui/phases.js";
import { savedPicker } from "./ui/history.js";
import { programActions } from "./ui/programs.js";
import { createReports } from "./ui/reports.js";

const runtimeMode =
  typeof EVOLVE_RUNTIME !== "undefined" ? EVOLVE_RUNTIME : "server";

function wrapWithBoundary(node) {
  return createElement(ErrorBoundary, null, node);
}

function createThemeStorage() {
  return {
    readTheme() {
      try {
        return localStorage.getItem("evolve-theme") || "system";
      } catch {
        return "system";
      }
    },
    writeTheme(value) {
      try {
        localStorage.setItem("evolve-theme", value);
      } catch {
        // Ignore storage errors for theme preference.
      }
    },
  };
}

function createSharedActions(app, render, reports, patients, theme, extra = {}) {
  return {
    ...theme,
    ...reports.actions,
    ...programActions(app, render),
    ...phaseActions(app, render),
    ...patients,
    closeModal,
    savedPicker: () => savedPicker(app),
    newVisit(id) {
      if (
        !confirm(
          "Bỏ chỉnh sửa chưa hoàn tất để tạo buổi mới? Phiếu đã lưu vẫn được giữ.",
        )
      )
        return;
      app.enter("phase", "follow", id);
      app.newNote();
      render();
    },
    enter(...args) {
      closeModal();
      if (args[0] === "report") return reports.actions.showCaseReport();
      if (args[0] === "edit" && app.tab === "edit") return;
      app.enter(...args);
      render();
    },
    editNote(id) {
      closeModal();
      app.editNote(id, () =>
        confirm("Thay bản nháp hiện tại bằng ghi chú đã lưu?"),
      );
      render();
    },
    ...extra,
  };
}

function bootOffline(root, theme) {
  const repository = createRepository({
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  });
  let data,
    blocked = false;
  try {
    data = repository.load();
  } catch {
    blocked = true;
  }
  function persist(records) {
    if (blocked) return false;
    try {
      repository.save(records);
    } catch {
      toast("Không thể lưu trên trình duyệt. Hãy xuất bản sao JSON.");
      return false;
    }
    return true;
  }
  const app = createSession(data ?? normalizeData(demoData()), persist);
  const reports = createReports(app, render);
  const patients = patientActions(
    app,
    render,
    {
      restore(raw) {
        const next = repository.restore(raw);
        blocked = false;
        return next;
      },
    },
    { isServer: false },
  );
  function render() {
    // Commit session changes before the next synchronous delegated action.
    flushSync(() =>
      root.render(
        wrapWithBoundary(createElement(Shell, { app, reports, render, blocked })),
      ),
    );
  }
  bindActions(createSharedActions(app, render, reports, patients, theme));
  app.save();
  render();
}

function ConnectionError({ message, onRetry }) {
  return createElement(
    "main",
    { className: "auth-shell" },
    createElement(
      "section",
      { className: "card auth-card", role: "alert" },
      createElement(
        "div",
        { className: "auth-brand" },
        createElement("img", { src: "evolve-logo.png", alt: "Evolve" }),
        createElement(
          "div",
          null,
          "evolve",
          createElement("span", null, "."),
          createElement("small", null, "PHYSIOTHERAPY"),
        ),
      ),
      createElement("h1", null, "Không kết nối được máy chủ"),
      createElement(
        "p",
        { className: "muted auth-lead" },
        message || "Vui lòng kiểm tra kết nối mạng và thử lại.",
      ),
      createElement(
        "button",
        { type: "button", className: "primary wide", onClick: onRetry },
        "Thử lại",
      ),
    ),
  );
}

function bootServer(root, theme) {
  let activeActions = { ...theme, closeModal };
  let cleanupListeners = () => {};

  const actionProxy = new Proxy(
    {},
    {
      has: (_, prop) => Object.hasOwn(activeActions, prop),
      get: (_, prop) =>
        Object.hasOwn(activeActions, prop) ? activeActions[prop] : undefined,
      getOwnPropertyDescriptor: (_, prop) =>
        Object.hasOwn(activeActions, prop)
          ? { configurable: true, enumerable: true, value: activeActions[prop] }
          : undefined,
    },
  );
  bindActions(actionProxy);

  function showLogin() {
    cleanupListeners();
    closeModal();
    activeActions = { ...theme, closeModal };
    document.title = "Đăng nhập · Evolve";
    flushSync(() =>
      root.render(
        wrapWithBoundary(
          createElement(Login, {
            onSuccess: (user) => startSession(user),
          }),
        ),
      ),
    );
  }

  function showConnectionError(message) {
    cleanupListeners();
    activeActions = { ...theme, closeModal };
    document.title = "Lỗi kết nối · Evolve";
    flushSync(() =>
      root.render(
        wrapWithBoundary(
          createElement(ConnectionError, {
            message,
            onRetry: () => void checkSession(),
          }),
        ),
      ),
    );
  }

  async function startSession(user) {
    cleanupListeners();
    let payload;
    try {
      payload = await fetchData();
    } catch (err) {
      if (err?.status === 401) {
        showLogin();
        return;
      }
      showConnectionError(err?.message);
      return;
    }

    let dataVersion = payload.version;
    let syncReady = false;
    const auth = {
      isServer: true,
      user,
      syncState: "saved",
      conflict: false,
      reloadFromServer: null,
      deletePatient: null,
    };

    let render = () => {};
    const syncQueue = createSyncQueue({
      getVersion: () => dataVersion,
      setVersion: (v) => {
        dataVersion = v;
      },
      onStatus(status) {
        if (auth.syncState !== status) {
          auth.syncState = status;
          render();
        }
      },
      onUnauthorized() {
        toast("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
        showLogin();
      },
      onConflict() {
        auth.conflict = true;
        toast("Dữ liệu đã thay đổi ở phiên khác. Vui lòng tải lại.");
        render();
      },
      onError(err) {
        toast(err?.message || "Chưa lưu được lên máy chủ.");
      },
    });

    function persist(records) {
      if (!syncReady) return true;
      return syncQueue.enqueue(records);
    }

    const app = createSession(normalizeData(payload.data), persist);
    syncReady = true;

    // Immediately flush explicit committing mutations to SQLite.
    for (const method of [
      "saveNote",
      "savePatient",
      "updatePlan",
      "updateSchedules",
      "updatePhase",
      "finishEpisode",
    ]) {
      const original = app[method];
      app[method] = (...args) => {
        const result = original(...args);
        void syncQueue.flush();
        return result;
      };
    }

    const reports = createReports(app, () => render());
    const patients = patientActions(
      app,
      () => render(),
      {
        async restore(raw) {
          const normalized = normalizeData(raw);
          syncQueue.cancel();
          const res = await restoreData(normalized);
          dataVersion = res.version;
          syncQueue.reset();
          auth.conflict = false;
          return normalizeData(res.data);
        },
      },
      { isServer: true },
    );

    auth.reloadFromServer = async ({ silent = false } = {}) => {
      try {
        const fresh = await fetchData();
        dataVersion = fresh.version;
        syncQueue.reset();
        auth.conflict = false;
        syncReady = false;
        app.replace(normalizeData(fresh.data));
        syncReady = true;
        render();
        if (!silent) toast("Đã tải dữ liệu mới nhất.");
      } catch (err) {
        if (err?.status === 401) showLogin();
        else toast(err?.message || "Không tải được dữ liệu mới.");
      }
    };

    auth.deletePatient = async (id) => {
      try {
        syncQueue.cancel();
        const res = await remoteDeletePatient(id);
        dataVersion = res.version;
        syncQueue.reset();
        auth.conflict = false;
        syncReady = false;
        app.replace(normalizeData(res.data));
        syncReady = true;
        render();
        toast("Đã xóa hồ sơ.");
        return true;
      } catch (err) {
        if (err?.status === 401) showLogin();
        else toast(err?.message || "Không xóa được hồ sơ.");
        return false;
      }
    };

    async function logout() {
      try {
        await syncQueue.flush({ keepalive: true });
      } catch {
        // Proceed with logout even if flush fails.
      }
      try {
        await authLogout();
      } catch {
        // Always return to login screen locally.
      }
      showLogin();
    }

    render = () => {
      flushSync(() =>
        root.render(
          wrapWithBoundary(
            createElement(Shell, {
              app,
              reports,
              render,
              blocked: false,
              auth,
            }),
          ),
        ),
      );
    };

    activeActions = createSharedActions(app, render, reports, patients, theme, {
      logout,
    });

    const onPageHide = () => {
      void syncQueue.flush({ keepalive: true });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void syncQueue.flush({ keepalive: true });
      }
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    cleanupListeners = () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      syncQueue.cancel();
    };

    render();
  }

  async function checkSession() {
    try {
      const res = await authMe();
      if (res?.authenticated && res.user) {
        await startSession(res.user);
      } else {
        showLogin();
      }
    } catch (err) {
      showConnectionError(err?.message);
    }
  }

  void checkSession();
}

function boot() {
  const root = createRoot($("#root"));
  const theme = initTheme(createThemeStorage());
  const isServer =
    runtimeMode === "server" && window.location.protocol !== "file:";
  if (isServer) bootServer(root, theme);
  else bootOffline(root, theme);
}

boot();
