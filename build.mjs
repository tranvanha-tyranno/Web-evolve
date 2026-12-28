import { build, context } from "esbuild";
import { mkdir, readFile, writeFile, copyFile, rm } from "node:fs/promises";
import path from "node:path";

const dev = process.argv.includes("--dev");
const offline = process.argv.includes("--offline");
const outArg = process.argv.find((a) => a.startsWith("--outdir="));
const outdir = outArg ? outArg.slice("--outdir=".length) : "dist";
const runtimeMode = offline ? "offline" : "server";

const options = {
  entryPoints: { app: "src/main.js", styles: "src/styles/index.css" },
  outdir,
  bundle: true,
  format: "iife",
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": '"production"',
    EVOLVE_RUNTIME: JSON.stringify(runtimeMode),
  },
  target: "es2022",
  charset: "utf8",
  minify: !dev,
  loader: { ".png": "dataurl", ".woff2": "file" },
  assetNames: "assets/[name]",
  logLevel: "info",
};

await mkdir(path.join(outdir, "assets"), { recursive: true });
const html = await readFile("index.html", "utf8");
await writeFile(path.join(outdir, "index.html"), html.replaceAll("dist/", ""));
for (const file of [
  "evolve-logo.png",
  "assets/minh.svg",
  "assets/Inter-LICENSE.txt",
  "assets/Lucide-LICENSE.txt",
]) {
  await copyFile(file, path.join(outdir, file));
}

// Remove only known artifacts of the pre-module distribution.
for (const old of [
  "core.js",
  "demo-case.js",
  "editor.js",
  "workflow.js",
  "reports.js",
  "shell.js",
  "reports.css",
  "assets/icons.js",
  "app.css",
]) {
  await rm(path.join(outdir, old), { force: true });
}

if (dev) {
  const ctx = await context(options);
  await ctx.watch();
  const { createAppServer } = await import("./server/index.js");
  const serverApp = createAppServer({
    port: Number(process.env.PORT || 4173),
    host: "127.0.0.1",
    staticDir: path.resolve(outdir),
  });
  await serverApp.listen();
  console.log(
    `Evolve dev server running at http://127.0.0.1:${process.env.PORT || 4173}`,
  );
  const shutdown = async () => {
    await ctx.dispose();
    await serverApp.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
} else {
  await build(options);
}
