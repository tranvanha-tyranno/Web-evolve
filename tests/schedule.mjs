import test from 'node:test';
import assert from 'node:assert/strict';
import {demoData} from '../src/data/demo.js';
import {normalizeData} from '../src/data/repository.js';
import {blank,recordNote} from '../src/domain/notes.js';
import {types} from '../src/domain/catalog.js';
import {reportModel} from '../src/reports/note.js';
import {caseReportModel} from '../src/reports/case.js';

const first={frequency:1,start:'2026-10-05',end:'2026-10-16'};
test('source plan survives migration and saved edits are left alone',()=>{
  const data=normalizeData(demoData());
  const minh=data.patients[1];
  assert.deepEqual(minh.phases[0].schedule,first);
  assert.equal(minh.notes.at(-1).episodeSnapshot[4].schedule.end,'2026-12-11');
  minh.phases[0].schedule.frequency=3;
  assert.equal(normalizeData(data).patients[1].phases[0].schedule.frequency,3);
  assert.equal(minh.notes[0].initialSchedule[0].frequency,1);
});
test('estimate includes both dates and distinguishes unspecified ranges',async()=>{
  const {visits}=await import('../src/domain/schedule.js');
  assert.equal(visits(first),2);
  assert.equal(visits({...first,end:first.start}),1);
  assert.equal(visits({...first,end:''}),null);
  assert.equal(visits({...first,frequency:2}),4);
});
test('reject impossible dates, reversed ranges and invalid frequency on restore',()=>{
  for(const bad of [{end:'2026-10-03'},{end:'2026-11-31'},{frequency:22},{frequency:1.5}]){
    const data=demoData();data.patients[0].phases[0].schedule={...first,...bad};
    assert.throws(()=>normalizeData(data));
  }
});
test('editing a saved note keeps its historical dates in the report',()=>{
  const p=normalizeData(demoData()).patients[0],phase=p.phases[0];
  phase.schedule={...first};
  const n=recordNote(p,blank(p,types[1],phase));
  phase.schedule.end='2026-10-29';
  const edited=recordNote(p,{...n,feedback:'Chỉnh sửa'});
  assert.equal(edited.phaseSchedule.end,'2026-10-16');
  assert.match(JSON.stringify(reportModel(p,edited)),/16\/10\/2026/);
  assert.doesNotMatch(JSON.stringify(reportModel(p,edited)),/29\/10\/2026/);
});
test('full PDF carries the saved visit schedule after the plan changes',()=>{
  const p=normalizeData(demoData()).patients[0], ph=p.phases[1];
  ph.schedule={frequency:2,start:'2027-01-12',end:'2027-01-28'};
  recordNote(p,blank(p,types[1],ph));
  ph.schedule.end='2027-02-11';
  assert.ok(caseReportModel(p).blocks.some(b=>b.text?.includes('28/01/2027')));
});
test('a backdated visit does not change the stored episode total',()=>{
  const p=normalizeData(demoData()).patients[1];
  const final=p.notes.at(-1);
  recordNote(p,{...blank(p,types[1],p.phases[0]),date:'2026-10-14'});
  const total=reportModel(p,final).blocks.find(b=>b.text?.includes('trong đợt điều trị tích cực:'));
  assert.match(total.text,/: 10$/);
});
