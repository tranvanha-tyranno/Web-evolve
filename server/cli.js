import { writeFile } from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db.js";

const [, , command, arg] = process.argv;

function usage() {
  console.log(`Evolve CLI
Usage:
  node server/cli.js reset-admin-code <new_code>
  node server/cli.js backup [output.json]`);
}

if (!command) {
  usage();
  process.exit(1);
}

const config = loadConfig();
const db = openDatabase(config);

try {
  if (command === "reset-admin-code") {
    if (!arg || arg.trim().length < 6) {
      console.error("Error: mã truy cập mới phải có ít nhất 6 ký tự.");
      process.exitCode = 1;
    } else {
      const res = db.resetAdminCode(arg.trim());
      db.logAudit({
        actorCodeId: res.id,
        actorLabel: "CLI",
        action: "cli_reset_admin_code",
        detail: "Đặt lại mã quản trị viên qua CLI và thu hồi toàn bộ phiên",
      });
      console.log(`Đã đặt lại mã quản trị viên (${res.codeHint}) và đăng xuất toàn bộ phiên cũ.`);
    }
  } else if (command === "backup") {
    const { data } = db.getData();
    const json = JSON.stringify(data, null, 2);
    if (arg) {
      const outPath = path.resolve(arg);
      await writeFile(outPath, json, "utf8");
      console.log(`Đã sao lưu ${data.patients.length} hồ sơ vào ${outPath}`);
    } else {
      process.stdout.write(json + "\n");
    }
  } else {
    usage();
    process.exitCode = 1;
  }
} finally {
  db.close();
}
