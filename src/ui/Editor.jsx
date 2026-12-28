import {useState, useRef, useLayoutEffect} from 'react';
import {Save,CheckCheck,FileClock,Plus,ChevronDown,Trash2,Route,Stethoscope,CalendarDays,Copy,Check,RotateCcw,TriangleAlert,PencilLine} from 'lucide-react';
import {types} from '../domain/catalog.js';
import {fmt} from '../shared/format.js';
import {hasContent} from '../domain/drafts.js';
import {titleFor} from './history.js';
import {phaseCompare,episodeSummary} from './comparisons.js';
import {toast} from './dom.js';
import {BookOpen} from 'lucide-react';
import {TestPicker,SourceLink} from './TestPicker.jsx';
import {copyMeasurements} from '../domain/library.js';

function Section({letter,title,initial,children}) {
  const [open,setOpen]=useState(Boolean(initial));
  return <details className="card soap" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary><span className="letter">{letter}</span><h3>{title}</h3><ChevronDown/></summary><div className="sectionbody">{children}</div></details>
}
function Field({draft,change,name,label,hint,choices,short}) {
  const props={id:`f-${name}`,value:draft[name]??'',onChange:e=>change(name,e.target.value)};
  return <div className="field"><label htmlFor={props.id}>{label}</label>{choices?<select {...props}>{choices.map(c=><option key={c}>{c}</option>)}</select>:short?<input {...props} placeholder={hint}/>:<textarea {...props} rows={3} placeholder={hint}/>}</div>
}
function Measurements({app,change,auth}) {
  const [picker,setPicker]=useState(false);
  const d=app.draft;
  const rows=d.objective;
  const table=useRef(null);
  const focus=useRef(false);
  useLayoutEffect(()=>{if(focus.current){table.current?.querySelector('tbody tr:last-child input')?.focus();focus.current=false}},[rows.length]);
  function update(i,key,value){change('objective',rows.map((o,j)=>j===i?{...o,[key]:value}:o))}
  function add(kind){focus.current=true;change('objective',[...rows,{kind,name:'',side:'—',value:'',unit:{ROM:'độ',MMT:'/5',Pain:'/10'}[kind]||''}])}
  function copy(){
    const list=app.notes().filter(n=>n.id!==d.id&&n.date<=d.date&&n.objective?.length);
    const prev=list.find(n=>n.phase===d.phase)||list.find(n=>n.type===types[0])||list[0];
    if(!prev)return toast('Chưa có mục đo trước đó');
    const next=copyMeasurements(rows,prev.objective);
    if(next.length===rows.length)return toast('Các mục đo đã có trong phiếu');
    change('objective',next);
  }
  return <><div className="lib-entry"><button className="primary" onClick={()=>setPicker(true)}><BookOpen/>Thư viện nghiệm pháp</button><button className="link" onClick={copy}><Copy/>Sao chép lần trước</button></div>
    {picker&&<TestPicker auth={auth} app={app} close={()=>setPicker(false)} insert={next=>{change('objective',next);setPicker(false);toast(`Đã thêm ${next.length-rows.length} mục đo`)}}/>}
    <div className="row actions"><small>Nhập tay</small>{['ROM','MMT','Special test','Pain','Functional test','Khác'].map(k=><button key={k} onClick={()=>add(k)}><Plus size={16}/>{k}</button>)}</div>
    {!!rows.length&&<div className="tablewrap" ref={table}><table className="measures"><thead><tr>{['Loại','Vị trí / test','Bên','Kết quả','Đơn vị',''].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row,i)=>{
      const cell=(key,name)=><td><input aria-label={`${name} ${i+1}`} value={row[key]??''} placeholder={name} onChange={e=>update(i,key,e.target.value)}/></td>;
      return <tr key={i}><td>{row.kind}</td><td>
        <input aria-label={`Vị trí / test ${i+1}`} value={row.name} placeholder="Vị trí / test" onChange={e=>update(i,'name',e.target.value)}/>
        <div className="lib-context"><details open={!!row.context}><summary>Điều kiện đo</summary>
          <textarea aria-label={`Điều kiện đo ${i+1}`} placeholder={row.contextHint||'Tư thế, thiết bị, triệu chứng…'} value={row.context||''} onChange={e=>update(i,'context',e.target.value)}/>
        </details><SourceLink source={row.source}/></div>
      </td><td><select aria-label={`Bên ${i+1}`} value={row.side} onChange={e=>update(i,'side',e.target.value)}>{['—','Trái','Phải','Hai bên'].map(v=><option key={v}>{v}</option>)}</select></td>{cell('value','Kết quả')}{cell('unit','Đơn vị')}<td><button className="bare danger" aria-label={`Xóa dòng ${i+1}`} onClick={()=>change('objective',rows.filter((_,j)=>j!==i))}><Trash2/></button></td></tr>
    })}</tbody></table></div>}</>
}

function ProgramChoices({app,change}) {
  const programs=app.currentPhase().programs;
  const ids=app.draft.programIds;
  return <div id="programs"><div className="row">{programs.length?programs.map(pr=>{
    const selected=ids.includes(pr.id);
    return <button key={pr.id} aria-pressed={selected} onClick={()=>change('programIds',selected?ids.filter(id=>id!==pr.id):[...ids,pr.id])}>{selected?<Check/>:<Plus/>}{pr.name}</button>
  }):<button className="soft" data-click="enter" data-arg="phase" data-second="programs"><Plus/>Thêm bài tập</button>}</div>
  {programs.filter(p=>ids.includes(p.id)).map(p=><div key={p.id} className="programbox"><strong>{p.name}</strong>{p.ex.map(e=><p key={e.id}>{e.name} · {e.set} × {e.rep} · {e.load}</p>)}</div>)}</div>
}

export function Editor({app,render,auth}) {
  const [revision,setRevision]=useState(0);
  const d=app.draft;
  const notes=app.scopedNotes();
  const editing=notes.some(n=>n.id===d.id);
  const follow=d.type===types[1], end=d.type===types[3], finish=d.type===types[4];
  const saveFailed=!app.stored || auth?.syncState==='error' || auth?.syncState==='conflict';
  const saveText=saveFailed
    ? <><TriangleAlert/>Chưa lưu được</>
    : auth?.syncState==='saving'
      ? <><CheckCheck/>Đang lưu…</>
      : editing
        ? <><PencilLine/>Đang chỉnh sửa</>
        : <><CheckCheck/>{revision?'Đã lưu nháp':'Tự lưu nháp'}</>;
  function change(key,value){app.change(key,value);setRevision(n=>n+1)}
  function field(name,label,hint,options){return <Field draft={d} name={name} label={label} hint={hint} change={change} {...options}/>}
  function start(){if(!hasContent(d)||confirm('Thay bản nháp bằng ghi chú mới?')){app.newNote();render()}}
  function save(){try{const note=app.saveNote();render();if(app.stored)toast('Đã lưu '+titleFor(note).toLowerCase())}catch(e){toast(e.message)}}
  const comparison=finish?episodeSummary(app):app.tab==='phase'&&!follow?phaseCompare(app):null;
  return <>
    <div className="editor-head"><div className="editor-title"><span className="eyebrow">Ghi chép lâm sàng · SOAP</span><div className="row"><h2>{titleFor(d)}</h2><span className={`draft ${saveFailed?'save-error':''}`} id="autosave" role="status">{saveText}</span></div></div>
    <div className="row tools">{!!notes.length&&<button className="soft" data-click="savedPicker"><FileClock/>Đã lưu ({notes.length})</button>}<button className="soft" aria-label="Ghi chú mới" onClick={start}><Plus/>Tạo mới</button><button className="primary" aria-label="Lưu ghi chú" onClick={save}><Save/>Lưu</button></div></div>
    <div className="visit card"><div><label htmlFor="visit-date">Ngày khám</label><div className="with-icon visit-day"><CalendarDays className="icon"/><input id="visit-date" type="date" value={d.date} onChange={e=>change('date',e.target.value)}/><span aria-hidden="true">{fmt(d.date)}</span></div></div>
    <div><label htmlFor="physio">Kỹ thuật viên</label><div className="with-icon"><Stethoscope className="icon"/><input id="physio" value={d.physio??''} onChange={e=>change('physio',e.target.value)}/></div></div>
    {app.tab!=='phase'&&<div><span className="label">Lộ trình</span><button className="route" data-click="openPlan"><Route className="icon"/>{app.patient.plan.length} giai đoạn<ChevronDown className="icon"/></button></div>}</div>
    {comparison&&<details className="card comparison"><summary>{finish?'Tổng kết đợt điều trị':'So sánh chỉ số'} <ChevronDown/></summary><div className="tablewrap" dangerouslySetInnerHTML={{__html:comparison}}/></details>}
    <Section letter="S" title="Triệu chứng" initial><div className={`grid2 ${follow?'single':''}`}>{field('feedback',follow?'Thay đổi từ buổi trước':'Triệu chứng chính','Mô tả triệu chứng…')}{!follow&&field('history','Tiền sử & hạn chế','Ghi nhận tiền sử…')}</div>
      <div className="pain"><div className="row"><h4>Mức độ đau <span className="muted">(NPRS)</span></h4><button className="link" disabled={d.pain==null} onClick={()=>change('pain',null)}><RotateCcw/>Bỏ chọn</button></div>
      <div className="scale" role="group" aria-label="Điểm đau NPRS">{Array.from({length:11},(_,i)=><button key={i} aria-pressed={d.pain===i} onClick={()=>change('pain',i)}>{i}</button>)}</div><div className="legend"><span>Không đau</span><span>Đau nhất</span></div></div>
    </Section>
    <Section letter="O" title="Thăm khám và đo lường" initial={d.objective.length}><Measurements app={app} change={change} auth={auth}/></Section>
    <Section letter="A" title="Nhận định" initial={d.assessment||d.goals}><div className={`grid2 ${follow?'single':''}`}>{field('assessment','Nhận định lâm sàng','Đánh giá tiến triển…')}{!follow&&field('goals','Mục tiêu & kết quả','Kết quả đã đạt…')}</div></Section>
    <Section letter="P" title="Kế hoạch" initial={d.intervention||d.plan||d.response||d.next||d.programIds.length||end||finish}>
      {app.tab==='phase'&&<ProgramChoices app={app} change={change}/>}
      <div className="grid2">{field('intervention','Can thiệp trong buổi','Bài tập, liều lượng…')}{field('response','Đáp ứng sau điều trị','Phản hồi sau buổi…')}{field('plan','Kế hoạch tiếp theo','Bài tập tại nhà…')}{field('next','Hẹn đánh giá lại','Ngày hẹn…',{short:true})}</div>
      {end&&field('phaseOutcome','Kết quả giai đoạn','',{choices:['Chưa kết luận','Đạt mục tiêu','Đạt một phần','Chưa đạt','Kết thúc sớm / chuyển hướng']})}
      {finish&&field('disposition','Hướng theo dõi','',{choices:['Đã kết thúc điều trị tích cực','Chuyển Maintenance / tái khám định kỳ','Tạm ngưng','Chuyển hướng / cơ sở khác']})}
    </Section>
    {!!notes.length&&(finish||end)&&<div className="savebar row"><button className="soft" data-click="showReport" data-arg={notes[0].id}>Xem báo cáo</button><button data-click={finish?'finishEpisode':'completePhase'}>{finish?'Xác nhận kết thúc đợt':'Hoàn thành giai đoạn'}</button></div>}
  </>
}
