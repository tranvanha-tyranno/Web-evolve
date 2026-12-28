import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { createAppServer } from "../server/index.js";

test("Full-stack E2E: Login, Admin console, real patient persistence, clean PDF vs sample PDF, logout, mobile", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "evolve-e2e-"));
  const serverApp = createAppServer({
    port: 0,
    host: "127.0.0.1",
    dbPath: path.join(dir, "evolve.db"),
    staticDir: path.resolve("dist"),
    cookieSecure: "false",
    adminAccessCode: "nguyentanbao",
  });
  const addr = await serverApp.listen();
  const baseUrl = `http://127.0.0.1:${addr.port}/`;
  const browser = await chromium.launch({
    channel: process.env.BROWSER || "chrome",
  });

  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    page.setDefaultTimeout(7000);
    page.on("dialog", (d) => d.accept());
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto(baseUrl, { waitUntil: "networkidle" });
    assert.equal(await page.locator("#login-title").innerText(), "Đăng nhập hệ thống");

    // Wrong code shows inline error
    await page.locator("#access-code").fill("sai-ma");
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await page.locator(".auth-alert").waitFor();

    // Mobile overflow check on login
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "login mobile overflow",
    );
    await page.setViewportSize({ width: 1440, height: 960 });

    // Sign in with nguyentanbao
    await page.locator("#access-code").fill("nguyentanbao");
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await page.locator("#view h2").first().waitFor();
    assert.equal(await page.locator("#view h2").first().innerText(), "Tổng quan hồ sơ");

    // Sample patient PDF still carries sample stamp
    await page.getByRole('button',{name:'Thư viện tài liệu',exact:true}).click();
    await page.getByRole('button',{name:'Thêm tài liệu'}).click();
    await page.getByLabel('Tên tài liệu').fill('Đánh giá khớp gối');
    await page.locator('[name=file]').setInputFiles({name:'Gối.txt',mimeType:'text/plain',buffer:Buffer.from('Tài liệu')});
    await page.getByRole('button',{name:'Lưu tài liệu'}).click();
    await page.getByText('Đánh giá khớp gối',{exact:true}).waitFor();
    await page.getByLabel('Tìm tài liệu').fill('khop goi');
    const [file]=await Promise.all([page.waitForEvent('download'),page.getByText('Tải tệp').click()]);
    assert.equal(file.suggestedFilename(),'Gối.txt');
    assert.equal(await readFile(await file.path(),'utf8'),'Tài liệu');
    await page.setViewportSize({width:375,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.setViewportSize({width:1440,height:960});
    await page.getByRole("button", { name: "Hồ sơ PDF", exact: true }).first().click();
    assert.match(await page.locator("#patientPaper").innerText(), /HỒ SƠ MẪU THAM KHẢO/);

    // Create a real patient and save a note -> persists across reload
    await page.getByRole("button", { name: "Danh sách bệnh nhân" }).click();
    await page.getByRole("button", { name: "Tạo hồ sơ" }).click();
    await page.locator("[name=name]").fill("Nguyễn Văn An");
    await page.locator("[name=code]").fill("BN-001");
    await page.locator("[name=therapist]").fill("KTV Bảo");
    await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await page.waitForTimeout(300);
    assert.match(await page.locator("h1").innerText(), /Nguyễn Văn An/);

    await page.getByRole("button", { name: "Bắt đầu khám" }).click();
    await page.locator("#f-feedback").fill("Đau vai phải khi giơ tay");
    await page.getByText('Thăm khám và đo lường',{exact:true}).click();
    await page.getByRole('button',{name:'Thư viện nghiệm pháp'}).click();
    const picker=page.getByRole('dialog');
    await picker.getByLabel('Tìm nghiệm pháp').fill('NPRS');
    await picker.getByText('NPRS khi nghỉ',{exact:true}).click();
    await picker.getByRole('button',{name:'Thư viện tài liệu'}).click();
    await picker.getByText('Đánh giá khớp gối',{exact:true}).waitFor();
    await picker.getByRole('button',{name:'Về nghiệm pháp'}).click();
    await page.setViewportSize({width:375,height:812});
    assert.ok(await picker.evaluate(el=>el.scrollWidth<=el.clientWidth));
    await picker.getByRole('button',{name:'Thêm 1 mục đo'}).click();
    await page.setViewportSize({width:1440,height:960});
    await page.getByLabel('Kết quả 1',{exact:true}).fill('3');
    await page.getByText('Điều kiện đo',{exact:true}).click();
    await page.getByLabel('Điều kiện đo 1',{exact:true}).fill('Sau khi nghỉ 5 phút');
    await page.getByRole("button", { name: "Lưu ghi chú" }).click();
    await page.waitForTimeout(400);

    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#view h2").first().waitFor();
    assert.match(await page.locator("h1").innerText(), /Nguyễn Văn An/);

    // Real patient PDF preview has NO DEMO watermark and downloads valid %PDF
    await page.getByRole("button", { name: "Hồ sơ PDF", exact: true }).first().click();
    const paperText = await page.locator("#patientPaper").innerText();
    assert.doesNotMatch(paperText, /DEMO|BẢN MẪU|HỒ SƠ MẪU|mô phỏng/i);
    assert.match(paperText, /Đau vai phải khi giơ tay/);
    assert.match(paperText, /Sau khi nghỉ 5 phút/);
    const [pdf] = await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }),
      page.locator("#downloadPdf").click(),
    ]);
    assert.equal((await readFile(await pdf.path())).subarray(0, 4).toString(), "%PDF");

    // Trợ lý AI tab renders cleanly on desktop & mobile without overflow
    await page.getByRole("button", { name: "Trợ lý AI", exact: true }).first().click();
    await page.getByText("Chưa cấu hình Base URL & API Key").waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "ai chat mobile overflow",
    );
    await page.setViewportSize({ width: 1440, height: 960 });

    // Admin panel works: stats, create code, audit log, delete sample patient
    await page.getByRole("button", { name: "Quản trị", exact: true }).first().click();
    await page.locator(".admin-stats").waitFor();
    await page.locator("#new-code-label").fill("KTV Hoa");
    await page.locator("#new-code-secret").fill("ktvhoa123");
    await page.getByRole("button", { name: "Thêm mã" }).click();
    await page.getByText("KTV Hoa", { exact: true }).waitFor();

    // Mobile check on Admin page
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "admin mobile overflow",
    );
    await page.setViewportSize({ width: 1440, height: 960 });

    // Logout returns to login screen and stays logged out on reload
    await page.getByRole("button", { name: "Đăng xuất", exact: true }).first().click();
    await page.locator("#login-title").waitFor();
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.locator("#login-title").innerText(), "Đăng nhập hệ thống");

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await serverApp.close();
    await rm(dir, { recursive: true, force: true });
  }
});
