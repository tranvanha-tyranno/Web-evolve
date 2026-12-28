import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
const b = await chromium.launch({ channel: process.env.BROWSER || "chrome" });
const page = await b.newPage({ viewport: { width: 1440, height: 1024 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept());
page.setDefaultTimeout(3000);
const ui = (s) => page.locator(s);
const click = (s) => ui(s).first().click();
const btn = async (name) => {
  const target = page.getByRole("button", { name, exact: true }).first();
  if (!(await target.isVisible()) && (await ui("#menu").isVisible()))
    await click("#menu");
  await target.click();
};
const fits = async () =>
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "page overflow",
  );
const out = "output/playwright/";
await mkdir(out, { recursive: true });
try {
  await page.goto(process.env.URL || "http://127.0.0.1:4173/", {
    waitUntil: "networkidle",
  });
  assert(await ui("h1").isVisible(), "missing patient header");
  assert.match(await ui("h1").innerText(), /Minh/);
  assert.equal(await ui("#view h2").first().innerText(), "Tổng quan hồ sơ");
  const rail = await ui("#context").boundingBox();
  const header = await ui(".top").boundingBox();
  const overview = await ui(".overview-head").boundingBox();
  assert(rail.x + rail.width <= header.x && overview.x >= header.x,
    "navigation overlaps the patient header or dashboard");
  assert(overview.y >= header.y + header.height && overview.y + overview.height <= page.viewportSize().height,
    "overview actions must be in the initial viewport");
  const ring = await ui(".ring svg").boundingBox();
  const score = await ui(".ring strong").boundingBox();
  assert(score.y >= ring.y && score.y + score.height <= ring.y + ring.height,
    "completed phase count is outside the progress ring");
  assert.match(await ui(".pain-metric").innerText(), /0\s*\/\s*10/);
  assert.equal(await ui(".outcome p").isVisible(), false);
  await ui(".outcome summary").click();
  assert.match(await ui(".outcome p").innerText(), /PSFS/);
  await ui(".recent-note").first().click();
  assert(await ui(".report-body").isVisible());
  await btn("Quay lại hồ sơ");
  await btn("Xem tổng kết");
  assert(await ui(".report-body").isVisible());
  await btn("Quay lại hồ sơ");
  assert(await ui(".overview-head").isVisible());
  await btn("Danh sách bệnh nhân");
  await ui("#search").fill("mau");
  await click("#patients button");
  assert.match(await ui("h1").innerText(), /Bệnh nhân mẫu/);
  await btn("Ghi tái khám");
  assert.equal(await ui("#stage").inputValue(), "ph2");
  assert.equal(await page.getByRole('button',{name:'Lưu ghi chú',exact:true}).count(), 1);
  assert.equal(await ui("#view details.soap[open]").count(), 1);
  await ui("#view details.soap").nth(2).locator("summary").click();
  await ui("#f-assessment").fill("Nhận định đang viết");
  await btn("Tổng quan");
  await btn("Ghi tái khám");
  assert(await ui("#f-assessment").isVisible());
  assert.equal(await ui("#f-assessment").inputValue(), "Nhận định đang viết");
  await btn("Giao diện");
  await btn("Tối");
  await page.reload();
  assert.equal(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).colorScheme,
    ),
    "dark",
  );
  await btn("Giao diện");
  await btn("Sáng");
  await btn("Danh sách bệnh nhân");
  await click("#patients button:last-child");
  await fits();
  console.log("PASS patient search, switching and theme persistence");
  if (!process.argv.includes("--shell")) {
    await page.screenshot({ path: out + "desktop.png" });
    await btn("Khám ban đầu");
    assert(await ui("#f-feedback").isVisible(), "missing editor");
    await ui("#f-feedback").fill("Thử nháp độc lập");
    await btn("0");
    await btn("Danh sách bệnh nhân");
    await click("#patients button");
    await btn("Khám ban đầu");
    assert.equal(await ui("#f-feedback").inputValue(), "");
    await btn("Danh sách bệnh nhân");
    await click("#patients button:last-child");
    await page.reload();
    await btn("Khám ban đầu");
    assert.equal(await ui("#f-feedback").inputValue(), "Thử nháp độc lập");
    assert.equal(
      await page
        .getByRole("button", { name: "0", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await btn("5 giai đoạn");
    await ui("#plan-count").selectOption("1");
    assert.equal(await ui("dialog input:checked").count(), 5);
    await page.keyboard.press("Escape");
    await btn("Lưu ghi chú");
    await btn("Lịch sử");
    assert.match(await ui("#notelist").innerText(), /Thử nháp độc lập/);
    await click("#notelist .pdf");
    const [pdf] = await Promise.all([
      page.waitForEvent("download"),
      click("#downloadPdf"),
    ]);
    await pdf.saveAs(out + "note.pdf");
    assert.equal(
      (await readFile(out + "note.pdf")).subarray(0, 4).toString(),
      "%PDF",
    );
    console.log(
      "PASS scoped drafts, zero pain score, plan protection, history, PDF",
    );
    await btn("Điều trị");
    await btn("Bài tập");
    assert(await ui("table").first().isVisible());
    await btn("Theo dõi");
    await ui(".actual").first().fill("2×8");
    await btn("Kết thúc");
    await btn("Điều trị");
    await btn("Theo dõi");
    assert.equal(await ui(".actual").first().inputValue(), "2×8");
    await btn("Khám ban đầu");
    await page.setViewportSize({ width: 390, height: 844 });
    await fits();
    await page.screenshot({ path: out + "phone.png" });
    for (const name of [
      "Điều trị",
      "Đánh giá",
      "Bài tập",
      "Theo dõi",
      "Điều trị",
      "Báo cáo",
      "Lịch sử giai đoạn",
      "Kết thúc",
      "Lịch sử",
      "Hồ sơ PDF",
    ]) {
      await btn(name);
      await fits();
    }
    console.log("PASS exercise tracking and mobile views");
    await btn("Tiến trình điều trị");
    assert(await ui("#view .plot svg").isVisible());
    assert.equal(await ui("dialog[open]").count(), 0);
    await btn("Mở menu");
    assert.equal(await ui("dialog[open] [aria-current=page]").innerText(), "Tiến trình điều trị");
    await btn("Sao lưu");
    assert.equal(await ui("dialog[open]").count(), 0, "mobile navigation should close after selection");
    assert(await ui('#view [data-click=backup]').isVisible());
    await fits();
    await btn("Danh sách bệnh nhân");
    const backup = await page.evaluate(() => {
      const dataKey = Object.keys(localStorage).find((key) =>
        key.startsWith("evolve"),
      );
      document.querySelector('[data-click="backup"]').click();
      return localStorage.getItem(dataKey);
    });
    assert(backup, "saved records were not available for a JSON round trip");
    const { writeFile } = await import("node:fs/promises");
    await writeFile(out + "backup.json", backup);
    await btn("Tạo hồ sơ");
    await ui("[name=name]").fill(
      "Bệnh nhân thử nghiệm có tên rất dài 0123456789",
    );
    await ui("[name=therapist]").fill("KTV");
    await btn("Lưu hồ sơ");
    await fits();
    assert.match(await ui("h1").innerText(), /0123456789/);
    await btn("Bắt đầu khám");
    await ui("details.soap").nth(1).locator("summary").click();
    await btn("ROM");
    await ui(".measures input").first().fill("Gập thân");
    await ui(".measures input").nth(1).fill("55");
    await btn("Lưu ghi chú");
    await btn("Lịch sử");
    await btn("Mở");
    assert.equal(await ui(".measures input").nth(1).inputValue(), "55");
    await btn("Danh sách bệnh nhân");
    await ui("#import").setInputFiles(out + "backup.json");
    await ui("#dialog").waitFor({ state: "hidden" });
    assert.match(await ui("h1").innerText(), /Minh/);
    console.log(
      "PASS progress, new profile, saved measurements and JSON roundtrip",
    );
    await btn("Khám ban đầu");
    await ui("#visit-date").fill("2026-10-28");
    await ui("#visit-date").blur();
    assert(
      await ui(".visit").getByText("28/10/2026", { exact: true }).isVisible(),
      "localized date missing",
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
