import assert from 'node:assert/strict';
import test from 'node:test';
import {demoData} from '../src/data/demo.js';
import {measurements} from '../src/domain/results.js';

test('Minh: restrict every series to phase 1, including the single special test',()=>{
  const {notes}=demoData().patients.find(p=>p.id==='EV-DEMO-FOOTBALL');
  const rows=measurements(notes,'demo-phase-1');
  assert.equal(rows.length,7);
  const [pain,rom]=rows;
  assert.deepEqual(pain.points.map(p=>p.number),[6,5,4,3]);
  assert.equal(pain.delta,-3);
  assert.equal(rom.delta,10);
  assert.deepEqual(rom.points.map(p=>p.number),[45,48,52,55]);
  const special=rows.find(r=>r.label.includes('Straight leg raise'));
  assert.equal(special.points[0].value,'Âm tính (giả lập)');
  assert.equal(special.delta,null);
  assert.equal(measurements(notes)[0].points.at(-1).number,0);
  const right=measurements(notes).filter(r=>r.label.includes('MMT') && r.label.includes('Phải'));
  assert.equal(right.length,1);
  assert(right[0].points.some(p=>p.value==='4+' && p.number===null));
  assert.equal(right[0].delta,1);
  assert.deepEqual(measurements(notes,'missing'),[]);
});

test('separate sides, units, kinds; keep zero, decimals and intermediate results, ignore blanks',()=>{
  const row=(value,side='Trái',unit='cm',kind='Khác')=>({kind,name:'A',value,side,unit});
  const notes=[
    {date:'2026-01-03',pain:0,objective:[row('0'),row('  ','Phải')]},
    {date:'2026-01-01',pain:2,objective:[row('2,5')]},
    {date:'2026-01-02',pain:null,objective:[row('1','Phải'),row('3','Trái','mm'),row('12','Trái','cm','ROM')]},
  ];
  const rows=measurements(notes);
  assert.deepEqual(rows.map(r=>r.delta),[-2,-2.5,null,null,null]);
  assert.equal(rows[2].points.length,1);
  assert.match(rows[2].label,/Phải/);
  assert.equal(rows[3].unit,'mm');
  assert.match(rows[4].label,/ROM/);
});

test('same-day entries follow save order; compare MMT grades on matching scales only',()=>{
  const note=(value,text)=>({date:'2026-01-01',objective:[
    {kind:'MMT',name:'A',value,unit:''},
    {kind:'Special test',name:'B',value:text},
  ]});
  const [mmt,special]=measurements([note('3/5','Dương tính'),note('4/5','Âm tính')]);
  assert.equal(mmt.delta,1);
  assert.equal(mmt.unit,'/5');
  assert.equal(special.delta,null);
  assert.deepEqual(special.points.map(p=>p.value),['Dương tính','Âm tính']);
  const rows=measurements([note('4/5',''),note('4/10','')]);
  assert.deepEqual(rows.map(r=>r.delta),[null,null]);
});
