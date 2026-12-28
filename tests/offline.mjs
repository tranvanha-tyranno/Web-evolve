import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
test("Offline package has private actions, creates exercise tracking, and exports a PDF without requests", async () => {
  const browser = await chromium.launch({
    channel: process.env.BROWSER || "chrome",
  });
  try {
    const page = await browser.newPage({ offline: true });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (r.url().startsWith("http")) errors.push(r.url());
    });
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).first().click();
    await page.goto(new URL("../dist/index.html", import.meta.url).href);
    assert.equal(
      await page.evaluate(() => typeof window.saveNote),
      "undefined",
    );
    assert.equal(
      await page.locator("[onclick],[onchange],[oninput]").count(),
      0,
    );
    await click('Khám ban đầu');
    await page.getByText('Thăm khám và đo lường',{exact:true}).click();
    await click('Thư viện nghiệm pháp');
    assert.equal(await page.getByRole('button',{name:'Thư viện tài liệu'}).count(),0);
    await page.getByLabel('Tìm nghiệm pháp').fill('goi arom');
    await page.getByRole('checkbox',{name:/Gối AROM · Gập.*Trái/}).first().check();
    await click('Thêm 1 mục đo');
    assert.equal(await page.getByLabel('Bên 1',{exact:true}).inputValue(),'Trái');
    await click("Điều trị");
    await click("Bài tập");
    await click("＋ Chương trình");
    await page.getByLabel("Tên chương trình").fill("Vận động");
    await click("＋ Bài tập");
    await page.getByLabel("Tên bài tập").fill("Bài mẫu");
    await click("Lưu chương trình");
    await click("Theo dõi");
    await page.getByRole("button", { name: "＋ Thêm ngày" }).last().click();
    await page.locator(".actual").last().fill("3×5");
    await page
      .getByLabel("Trạng thái thực hiện")
      .last()
      .selectOption("Hoàn thành");
    await page
      .getByLabel(/Ghi chú ngày/)
      .last()
      .fill("Đã tập");
    await click("Hồ sơ PDF");
    assert.match(await page.locator(".report-body").innerText(), /Đã tập/);
    const [pdf] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      click("Tải toàn bộ PDF"),
    ]);
    assert.equal(
      (await readFile(await pdf.path())).subarray(0, 4).toString(),
      "%PDF",
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
