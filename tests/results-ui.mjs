import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {demoData} from '../src/data/demo.js';

test('mobile selection identifies side before long names and preserves rate units on both pages', async t=>{
  const browser=await chromium.launch({channel:process.env.BROWSER || 'chrome'});
  t.after(()=>browser.close());
  const data=demoData();
  const notes=data.patients[1].notes.filter(n=>n.phase==='demo-phase-1');
  for (const [i,n] of [notes[0],notes.at(-1)].entries()) {
    for (const side of ['Trái','Phải']) n.objective.push({kind:'ROM',name:'Gập khớp vai chủ động khi nằm ngửa không có hỗ trợ',side,unit:'°',value:'100'});
    n.objective.push({kind:'Khác',name:'Nhịp thở',side:'—',unit:'/min',value:String(15+i)});
  }
  const page=await browser.newPage({viewport:{width:360,height:800}});
  await page.addInitScript(d=>localStorage.setItem('evolve-demo-v1',JSON.stringify(d)),data);
  await page.goto(process.env.URL || new URL('../dist/index.html',import.meta.url).href);
  const select=page.getByRole('combobox',{name:'Chọn chỉ số'});
  await t.test('both sides visible before the shared name',async()=>{
    for (const side of ['Trái','Phải']) {
      const option=select.locator('option').filter({hasText:'Gập khớp'}).filter({hasText:side});
      await select.selectOption({label:await option.innerText()});
      const label=await select.locator('option:checked').innerText();
      assert(label.indexOf(side)<label.indexOf('Gập khớp'),label);
    }
  });
  await t.test('rate retains its unit',async()=>{
    await select.selectOption({label:await select.locator('option').filter({hasText:'Nhịp thở'}).innerText()});
    assert.match(await page.locator('.pain-metric').innerText(),/Tăng 1\/min/);
    await page.getByRole('button',{name:'Tiến trình',exact:true}).click();
    await page.locator('.milestone').first().click();
    assert.match(await page.locator('#phase-results').innerText(),/Tăng 1\/min/);
  });
});

test('overview test selection and phase-specific results, chronological readings and history', async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER || 'chrome'});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:980},reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(process.env.URL || new URL('../dist/index.html',import.meta.url).href,{waitUntil:'networkidle',timeout:30000});
    const select=page.getByRole('combobox',{name:'Chọn chỉ số'});
    const choose=async name=>select.selectOption({label:await select.locator('option').filter({hasText:name}).innerText()});
    assert.equal(await select.locator('option').count(),7);
    await choose('ROM');
    assert.match(await page.locator('.pain-metric').innerText(),/Tăng 25°/);
    await page.screenshot({path:'output/playwright/results-overview.png'});
    await choose('Straight leg raise');
    assert.match(await page.locator('.pain-panel').innerText(),/Âm tính/);
    assert.equal(await page.locator('.plot').count(),0);
    await page.getByRole('button',{name:'Tiến trình',exact:true}).click();
    const panel=page.locator('#phase-results');
    const phase=page.locator('.milestone');
    assert.equal(await phase.count(),5);
    await phase.first().click();
    const text=await panel.innerText();
    assert.match(text,/Giảm 3 điểm/);
    assert.match(text,/Tăng 10°/);
    assert.match(text,/Chỉ đo 1 lần/);
    assert.equal(await panel.locator('summary').count(),7);
    await panel.locator('summary').filter({hasText:'ROM'}).click();
    const rom=panel.locator('details').filter({hasText:'ROM'});
    assert.deepEqual(await rom.locator('li strong').allTextContents(),['45°','48°','52°','55°']);
    await page.screenshot({path:'output/playwright/results-phase.png',fullPage:true});
    await phase.nth(1).click();
    assert.doesNotMatch(await panel.innerText(),/05\/10\/2026/);
    await page.getByRole('button',{name:'Toàn đợt',exact:true}).click();
    assert.match(await panel.innerText(),/Tăng 25°/);
    await page.setViewportSize({width:360,height:800});
    await page.evaluate(()=>window.scrollTo(0,0));
    assert((await phase.last().boundingBox()).y < 730,'phase 5 should fit in the phone viewport');
    await phase.first().click();
    assert.match(await panel.innerText(),/1 buổi\/tuần/);
    await panel.locator('summary').filter({hasText:'ROM'}).click();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:'output/playwright/results-phone.png'});
    await panel.getByRole('button',{name:'Lịch sử giai đoạn'}).click();
    assert.equal(await page.locator('#stage').inputValue(),'demo-phase-1');
    assert.equal(await page.locator('#notelist article').count(),4);
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
});
