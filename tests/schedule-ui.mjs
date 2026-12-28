import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

test('edit planned visits from initial consultation and retain them after reload',async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER || 'chrome'});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:940}});
    page.setDefaultTimeout(7000);
    page.setDefaultNavigationTimeout(30000);
    await page.emulateMedia({reducedMotion:'reduce'});
    const click=name=>page.getByRole('button',{name,exact:true}).first().click();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(process.env.URL || new URL('../dist/index.html',import.meta.url).href);
    await click('Khám ban đầu');
    await page.locator('.visit .route').click();
    assert.match(await page.locator('.plan-step').first().innerText(),/05\/10\/2026/);
    const frequency=page.getByLabel('Kiểm soát đau · Buổi/tuần');
    await frequency.fill('2');
    await page.getByLabel('Kiểm soát đau · Đến ngày').fill('2026-10-04');
    await click('Xong');
    await page.getByText('Ngày kết thúc phải từ ngày bắt đầu trở đi.',{exact:true}).waitFor();
    await page.getByLabel('Kiểm soát đau · Đến ngày').fill('2026-10-16');
    await frequency.focus();
    assert.match(await page.locator('.plan-step').first().innerText(),/16\/10\/2026/);
    await click('Xong');
    await page.reload();
    await click('Tiến trình điều trị');
    const first=page.getByRole('button',{name:/Kiểm soát đau/}).first();
    assert.match(await first.innerText(),/2 đã ghi · 4 dự kiến/);
    assert.match(await first.innerText(),/Hoàn thành/);
    await page.screenshot({path:'output/playwright/schedule-progress.png'});
    await click('Điều chỉnh');
    await frequency.fill('3');
    await click('Thêm duy trì');
    await click('Lộ trình');
    assert.equal(await frequency.inputValue(),'3');
    await click('Xong');
    await click('Tiến trình điều trị');
    await page.setViewportSize({width:360,height:800});
    await click('Điều chỉnh');
    assert.equal(await frequency.inputValue(),'3');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    assert(await page.locator('#dialog').evaluate(el=>el.scrollWidth <= el.clientWidth));
    await page.keyboard.press('Escape');
    for (const nav of ['Tổng quan','Khám ban đầu','Điều trị','Kết thúc','Lịch sử','Bài tập','Theo dõi','Tiến trình điều trị','Hồ sơ PDF','Sửa hồ sơ','Sao lưu']) {
      await click('Mở menu');
      await page.getByRole('dialog',{name:'Menu'}).getByRole('button',{name:nav,exact:true}).click();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),nav);
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
});
