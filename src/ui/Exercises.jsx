import {useState} from 'react';
import {date,fmt} from '../shared/format.js';
import {types} from '../domain/catalog.js';
import {createDay,updateTrack} from '../domain/programs.js';
import {toast} from './dom.js';

export function Programs({app}) {
  const {programs}=app.currentPhase();
  return <><div className="sectionhead"><h2>Bài tập</h2><button className="primary" data-click="programDialog">＋ Chương trình</button></div>
    {programs.map(pr=><section className="card" key={pr.id}><div className="sectionhead"><div><h3>{pr.name}</h3><p>{fmt(pr.start)}{pr.notes&&` · ${pr.notes}`}</p></div>
    <div className="row"><button className="small soft" data-click="programDialog" data-arg={pr.id}>Sửa</button><button className="small" data-click="duplicateProgram" data-arg={pr.id}>Nhân bản</button><button className="primary small" data-click="enter" data-arg="phase" data-second="tracking">Theo dõi ngay</button></div></div>
    <div className="tablewrap"><table><thead><tr>{['Bài tập','Hiệp','Lần / thời gian','Tải','Tần suất','Lưu ý'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{pr.ex.map(ex=><tr key={ex.id}>{['name','set','rep','load','freq','note'].map(field=><td key={field}>{ex[field]||'—'}</td>)}</tr>)}</tbody></table></div></section>)}
    {!programs.length&&<p className="empty">Chưa có chương trình.</p>}</>
}

function Journal({app,pr,visits,render}) {
  const [day,setDay]=useState(date);
  const days=Object.values(pr.tracking).sort((a,b)=>a.date.localeCompare(b.date));
  const rows=new Map(pr.ex.map(e=>[e.id,e]));
  for(const d of days)for(const ex of d.ex)if(!rows.has(ex.id))rows.set(ex.id,ex);
  function add(){if(!day)return toast('Chọn ngày tập');createDay(pr,day);app.save();render()}
  function change(day,exercise,field,value){updateTrack(app.currentPhase(),pr.id,day,exercise,field,value);app.save();if(field==='state')render()}
  return <section className="card"><div className="track-header"><div><h3>{pr.name}</h3><p>{pr.ex.length} bài · {days.length} ngày</p></div><div className="row"><input aria-label="Ngày tập" type="date" value={day} onChange={e=>setDay(e.target.value)}/><button className="primary" onClick={add}>＋ Thêm ngày</button></div></div>
    {!days.length?<p className="empty">Chưa có ngày tập.</p>:<div className="tablewrap"><table className="track-matrix"><thead><tr><th>Bài tập</th>{days.map(d=><th key={d.date}>{fmt(d.date)}<small>{visits.filter(n=>n.date===d.date&&n.programIds.includes(pr.id)).length} buổi tái khám</small></th>)}</tr></thead><tbody>
    {[...rows.values()].map(ex=><tr key={ex.id}><td><strong>{ex.name}</strong><small>{[ex.set&&`${ex.set} hiệp`,ex.rep,ex.load].filter(Boolean).join(' · ')}</small></td>{days.map(d=>{
      const row=d.ex.find(r=>r.id===ex.id);
      if(!row)return <td key={d.date}>—</td>;
      return <td key={d.date} className={row.state==='Hoàn thành'?'done':row.state==='Điều chỉnh'?'changed':''}><small>KH: {[row.set,row.rep,row.load].filter(Boolean).join(' / ')}</small><input className="actual" aria-label={`Thực tế ${row.name} ${fmt(d.date)}`} defaultValue={row.actual} placeholder="2×10 / 5 kg" onChange={e=>change(d.date,row.id,'actual',e.target.value)}/><select aria-label="Trạng thái thực hiện" defaultValue={row.state} onChange={e=>change(d.date,row.id,'state',e.target.value)}>{['','Hoàn thành','Điều chỉnh','Không thực hiện'].map(s=><option key={s} value={s}>{s||'Chưa ghi nhận'}</option>)}</select></td>
    })}</tr>)}<tr><td>Ghi chú</td>{days.map(d=><td key={d.date}><textarea aria-label={`Ghi chú ngày ${fmt(d.date)}`} defaultValue={d.note} onChange={e=>change(d.date,null,'note',e.target.value)}/></td>)}</tr></tbody></table></div>}
  </section>
}

export function Tracking({app,render}) {
  const phase=app.currentPhase();
  const visits=app.notes().filter(n=>n.phase===phase.id&&n.type===types[1]);
  return <><div className="sectionhead"><h2>Nhật ký tập</h2><button className="soft" data-click="enter" data-arg="phase" data-second="programs">Quản lý bài tập</button></div>{phase.programs.map(pr=><Journal key={pr.id} pr={pr} app={app} render={render} visits={visits}/>)}{!phase.programs.length&&<p className="empty">Chưa có bài tập.</p>}</>
}
