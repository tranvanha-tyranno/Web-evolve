import { chromium } from "playwright";
import assert from "node:assert/strict";
import { test, after, beforeEach } from "node:test";
const browser = await chromium.launch({
  channel: process.env.BROWSER || "chrome",
});
const page = await browser.newPage();
page.setDefaultTimeout(4000);
page.on("dialog", (d) => d.accept());
const click = (name) =>
  page.getByRole("button", { name, exact: true }).first().click();
const text = (t) => page.locator("#f-feedback").fill(t);
beforeEach(async () => {
  await page.goto(process.env.URL || "http://127.0.0.1:4173/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await click("Danh sách bệnh nhân");
  await click("Tạo hồ sơ");
  await page.locator("[name=name]").fill("Thử nghiệm");
  await page.locator("[name=therapist]").fill("KTV");
  await click("Lưu hồ sơ");
  await click("Bắt đầu khám");
});
after(() => browser.close());
test('Compact navigation keeps its labels, current page and draft', async () => {
  await text('Giữ bản nháp');
  await click('Thu gọn menu');
  assert((await page.locator('#context').boundingBox()).width < 100);
  await click('Tiến trình điều trị');
  assert.equal(await page.locator('#context [aria-current=page]').getAttribute('aria-label'),'Tiến trình điều trị');
  await click('Khám ban đầu');
  await click('Mở rộng menu');
  assert.equal(await page.locator('#f-feedback').inputValue(),'Giữ bản nháp');
});
test("Progress and management links navigate in place and preserve work", async () => {
  await text('Nháp chưa xong');
  const inPage = async (label, heading = label) => {
    await click(label);
    assert.equal(await page.locator('dialog[open]').count(), 0, label);
    assert.equal(await page.locator('#context [aria-current=page]').innerText(), label);
    assert.equal(await page.locator('#view h2').first().innerText(), heading);
  };
  await inPage('Tiến trình điều trị');
  assert.match(await page.locator('#view').innerText(), /Chưa ghi nhận điểm đau/);
  await click('Điều chỉnh');
  await page.locator('#plan-count').selectOption('3');
  await click('Xong');
  await page.getByRole('button',{name:/Vận động và ổn định/}).click();
  assert.match(await page.locator('#view').innerText(), /Chưa có kết quả/);
  await click('Ghi tái khám');
  assert.equal(await page.locator('#stage').evaluate(el=>el.selectedIndex),1);
  await inPage('Tổng quan','Tổng quan hồ sơ');
  await click('Tiến trình');
  assert.equal(await page.locator('#context [aria-current=page]').innerText(),'Tiến trình điều trị');
  await inPage('Sửa hồ sơ');
  await click('Hủy');
  assert.equal(await page.locator('#view h2').first().innerText(),'Tiến trình điều trị');
  await inPage('Sao lưu');
  assert(await page.getByRole('button',{name:'Nhập bản sao'}).isVisible());
  await click('Khám ban đầu');
  assert.equal(await page.locator('#f-feedback').inputValue(),'Nháp chưa xong');
});
test("Autosave stops claiming success after a failed write", async () => {
  await text("Đã ghi");
  assert.equal(await page.locator("#autosave").innerText(), "Đã lưu nháp");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await text("Không ghi được");
  assert.equal(await page.locator("#autosave").innerText(), "Chưa lưu được");
});
test("An existing follow-up is distinct from a new visit on the overview", async () => {
  await text("Khám lần đầu");
  await click("Lưu ghi chú");
  await click("Điều trị");
  await text("Buổi cũ");
  await click("Lưu ghi chú");
  await click("Lịch sử giai đoạn");
  await click("Mở");
  await text("Đang sửa phiếu cũ");
  await click("Tổng quan");
  assert.equal(
    await page.locator(".overview-head .primary").innerText(),
    "Tiếp tục sửa",
  );
  await click("Tiếp tục sửa");
  assert.equal(
    await page.locator("#f-feedback").inputValue(),
    "Đang sửa phiếu cũ",
  );
  await click("Tổng quan");
  await click("Tạo buổi mới");
  assert.equal(await page.locator("#f-feedback").inputValue(), "");
  await text("Buổi mới");
  await click("Lưu ghi chú");
  await click("Lịch sử giai đoạn");
  assert.match(
    await page.locator("#notelist").innerText(),
    /Buổi mới.*Buổi cũ/s,
  );
});
test("Rapid navigation finishes on the requested tab; reduced motion disables entry effects", async (t) => {
  const viewport = page.viewportSize();
  t.after(async () => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize(viewport);
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await click("Mở menu");
  await click("Tổng quan");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  const jumps = () =>
    page.evaluate(() => {
      const widths = [];
      for (const tab of [
        "phase",
        "all",
        "discharge",
        "initial",
        "phase",
        "discharge",
        "all",
      ]) {
        document.querySelector(`#context [data-arg="${tab}"]`).click();
        widths.push(document.documentElement.scrollWidth);
      }
      return {
        widths,
        selected: document.querySelector("#context [aria-current=page]")
          .textContent,
        animated: document
          .getAnimations()
          .some((a) =>
            document.querySelector("#view").contains(a.effect.target),
          ),
      };
    });
  const result = await jumps();
  assert.equal(result.selected, "Lịch sử");
  assert(result.widths.every((w) => w === 320));
  assert(result.animated);
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal((await jumps()).animated, false);
});
test("Reopening a note retains edits to that note", async () => {
  await text("Ban đầu");
  await click("Lưu ghi chú");
  await click("Lịch sử");
  await click("Mở");
  await text("Chưa hoàn tất");
  await click("Lịch sử");
  await click("Mở");
  assert.equal(await page.locator("#f-feedback").inputValue(), "Chưa hoàn tất");
});
test("Reducing the plan retains a phase with an unfinished visit and one with a goal", async () => {
  await click("1 giai đoạn");
  await page.locator("#plan-count").selectOption("3");
  await click("Xong");
  await click("Điều trị");
  await page.locator("#stage").selectOption({ index: 1 });
  await text("Buổi 2");
  await page.locator("#stage").selectOption({ index: 2 });
  await click("Mục tiêu / trạng thái");
  await page.locator("[name=goal]").fill("Bước 3");
  await click("Lưu");
  await click("Lộ trình");
  await page.locator("#plan-count").selectOption("1");
  await click("Xong");
  assert.equal(await page.locator("#stage option").count(), 3);
});
test("Only maintenance remains active after switching", async () => {
  await click("1 giai đoạn");
  await click("Thêm duy trì");
  await click("Bắt đầu giai đoạn");
  await page.locator("#stage").selectOption({ index: 0 });
  assert.equal(
    await page.locator(".phasebar .status").innerText(),
    "Tạm ngưng",
  );
});
test("Case report has all consultations and closing notes in order", async () => {
  for (const s of [
    "Khám lần một",
    "Khám lần hai",
    "Kết thúc lần một",
    "Kết thúc lần hai",
  ]) {
    if (s.startsWith("Kết")) await click("Kết thúc");
    await text(s);
    await click("Lưu ghi chú");
  }
  await click("Hồ sơ PDF");
  assert.match(
    await page.locator(".report-body").innerText(),
    /Khám lần một.*Khám lần hai.*Kết thúc lần một.*Kết thúc lần hai/s,
  );
});
test("Editing a patient from a PDF preview refreshes the preview", async () => {
  await click("Hồ sơ PDF");
  await click("Sửa hồ sơ");
  await page.getByRole("textbox", { name: "Tên hiển thị" }).fill("Mẫu 2");
  await click("Lưu hồ sơ");
  assert.match(await page.locator("#view").innerText(), /Mẫu 2/);
});
