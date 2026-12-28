import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";
import { context } from "esbuild";

function runNode(args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      stdio: "inherit",
      env: { ...process.env, ...env },
    });
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

const offlineDir = ".tmp-static-dist";
const buildCode = await runNode(["build.mjs", "--offline", `--outdir=${offlineDir}`]);
if (buildCode !== 0) {
  process.exit(buildCode);
}

const server = await context({ entryPoints: [], write: false });
try {
  const { port } = await server.serve({
    host: "127.0.0.1",
    port: 0,
    servedir: offlineDir,
  });

  // 1. Existing domain, offline UI, and file:// tests against offline build
  const offlineCode = await runNode(
    [
      "--test",
      "--test-concurrency=1",
      "tests/domain.mjs",
      "tests/library.mjs",
      "tests/results.mjs",
      "tests/results-ui.mjs",
      "tests/schedule.mjs",
      "tests/schedule-ui.mjs",
      "tests/check.mjs",
      "tests/workflow.mjs",
      "tests/offline.mjs",
    ],
    { URL: `http://127.0.0.1:${port}/` },
  );

  // 2. Production API & Full-stack E2E tests against real dist/ + server/index.js
  const serverCode = await runNode([
    "--test",
    "--test-concurrency=1",
    "tests/api.mjs",
    "tests/mcp.mjs",
    "tests/ai.mjs",
    "tests/server-e2e.mjs",
  ]);

  process.exitCode = offlineCode !== 0 ? offlineCode : serverCode;
} finally {
  await server.dispose();
  await rm(offlineDir, { recursive: true, force: true });
}
