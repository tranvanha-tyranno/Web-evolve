import {useRef,useState} from 'react';
import {motion} from 'motion/react';
import {Activity,ArrowRight,ArrowUpRight,ChevronDown,ChevronRight,CircleCheck,Plus,Route,Settings2,PencilLine,CalendarDays,Stethoscope,NotebookPen,ClipboardCheck,FileChartColumn} from 'lucide-react';
import {OverviewResults,PhaseResults} from './Results.jsx';
import {summarize} from '../domain/overview.js';
import {phaseName,phaseOf,types} from '../domain/catalog.js';
import {titleFor} from './history.js';
import {date,fmt} from '../shared/format.js';
import {actualVisits,timing,visits as plannedVisits} from '../domain/schedule.js';

function NextAction({summary:s}) {
  if(s.action==='report') return <button className="primary" data-click={s.final?'showReport':'showCaseReport'} data-arg={s.final?.id}>Xem tổng kết <ArrowUpRight/></button>;
  if(s.action==='review') return <button className="primary" data-click="enter" data-arg="progress">Xem lộ trình <ArrowRight/></button>;
  if(s.action==='initial') return <button className="primary" data-click="enter" data-arg="initial"><Plus/> Bắt đầu khám</button>;
  return <div className="row"><button className="primary" data-click="enter" data-arg="phase" data-second="follow" data-third={s.phase.id}>{s.editingVisit?<><PencilLine/>Tiếp tục sửa</>:<><Plus/>Ghi tái khám</>}</button>{s.editingVisit&&<button className="soft" data-click="newVisit" data-arg={s.phase.id}>Tạo buổi mới</button>}</div>
}

function Recent({notes,edit=false}) {
  return <section className="card recent-notes"><div className="sectionhead"><h3>Ghi chú gần đây</h3><button className="link" data-click="enter" data-arg="all">Xem tất cả <ArrowRight size={18}/></button></div>
    {notes.slice(0,edit?4:3).map(n=>{
      const Icon=edit?PencilLine:n.type===types[4]?ClipboardCheck:n.type===types[3]?FileChartColumn:NotebookPen;
      return <button key={n.id} className="recent-note" data-click={edit?'editNote':'showReport'} data-arg={n.id}><span className="note-text"><Icon/><strong>{titleFor(n)}</strong></span><span className="note-date">{fmt(n.date)}</span><span className="note-pain">{Number.isInteger(n.pain)&&<><Activity size={16}/> {n.pain}/10</>}</span><ChevronRight size={19}/></button>})}
    {!notes.length&&<p className="empty">Chưa có ghi chú.</p>}</section>
}

export function Dashboard({app}) {
  const s=summarize(app);
  const {patient:p}=app;
  const {closed,phase,plan,completed,goal,notes}=s;
  return <><section className="overview-head"><div className="hero-copy"><div className="hero-meta"><span className="eyebrow">Hồ sơ điều trị</span><span className="status"><CircleCheck size={15}/>{p.status}</span></div><h2>Tổng quan hồ sơ</h2><p>{p.condition?.replace(/ \(giả lập\)$/,'')||'Chưa nhập tình trạng'}</p><NextAction summary={s}/></div><div className="hero-trace" aria-hidden="true"><svg viewBox="0 0 310 160" fill="none"><path d="M8 135C66 134 70 35 123 35s55 82 106 82c33 0 44-48 73-64"/><path d="M8 150c62 0 65-96 115-96s61 80 106 80c33 0 54-41 73-51"/><circle cx="123" cy="35" r="5"/><circle cx="229" cy="117" r="5"/></svg></div></section>
    <div className="overview-grid"><section className="card outcome"><h3><Route/>Lộ trình phục hồi</h3>
      <div className="progress-label"><div className="ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43"/><circle cx="50" cy="50" r="43" pathLength="100" strokeDasharray={`${100*completed/plan.length} 100`}/></svg><strong>{completed}<span>/{plan.length}</span></strong></div>
      <div><strong>{!closed&&phase?phaseName(phase.name):'Giai đoạn hoàn thành'}</strong><small>{s.visits} buổi tái khám</small><div className="plan-track" aria-hidden="true">{plan.map(ph=><i key={ph.id} className={ph.status==='Hoàn thành'?'done':ph===phase?'current':''}/>)}</div></div></div>
        <div className="outcome-actions"><button className="soft" data-click="enter" data-arg="progress">Tiến trình <ArrowRight size={18}/></button>
        {goal?<details><summary>{closed?'Kết quả':'Mục tiêu'}<ChevronDown size={18}/></summary><p>{goal}</p></details>:!closed&&<button className="soft" data-click="enter" data-arg="edit"><Plus/>Mục tiêu</button>}</div>
    </section><OverviewResults notes={p.notes}/></div>
    <Recent notes={notes}/><div className="case-info row"><span><CalendarDays size={17}/>Bắt đầu {fmt(p.start)}</span><span><Stethoscope size={17}/>{p.therapist||'Chưa phân công'}</span></div></>
}

function PhaseSchedule({patient,phase}) {
  const count=plannedVisits(phase.schedule);
  return <span className="result-schedule">
    <small>{timing(phase.schedule)||'Chưa đặt lịch dự kiến'}</small>
    <small>{actualVisits(patient,phase)} đã ghi{count!=null?` · ${count} dự kiến`:''}</small>
  </span>;
}

export function Progress({app}) {
  const {notes,completed,plan,visits}=summarize(app);
  const [selected,setSelected]=useState(null);
  const results=useRef(null);
  const phases=app.phases();
  const phase=phases.find(ph=>ph.id===selected);
  function choose(id){
    setSelected(id);
    if(window.matchMedia('(max-width: 900px)').matches) results.current.scrollIntoView({block:'start'});
  }
  const today=date();
  return <><div className="sectionhead page-heading"><div><h2>Tiến trình điều trị</h2><p>Chọn giai đoạn để xem thay đổi của từng chỉ số.</p></div><button className="primary" data-click="openPlan"><Settings2/>Điều chỉnh</button></div>
    <div className="overview-grid journey-grid"><div className="journey-side"><section className="card journey"><h3><Route/>Lộ trình <small>{completed}/{plan.length} hoàn thành</small></h3>
    <button className="all-results" aria-pressed={!phase} aria-controls="phase-results" onClick={()=>choose(null)}>Toàn đợt<ArrowRight/></button>
    {phases.map((ph,i)=>{
      const done=ph.status==='Hoàn thành';
      const overdue=!done && ph.status!=='Tạm ngưng' && ph.schedule?.end && ph.schedule.end<today;
      return <motion.button key={ph.id} className={`milestone ${done?'complete':''}`} aria-pressed={ph===phase} aria-controls="phase-results" onClick={()=>choose(ph.id)} initial={{opacity:0.65}} animate={{opacity:1}} transition={{delay:i*.04}}>
        <span className="step-icon">{phaseOf(ph)+1||'+'}</span>
        <span className="milestone-copy"><strong>{phaseName(ph.name)}</strong>
          <PhaseSchedule patient={app.patient} phase={ph}/>
          <span className={`milestone-state${overdue?' overdue':''}`}>{ph.status}{overdue&&<small>Quá mốc dự kiến</small>}</span>
        </span><ChevronRight size={17}/>
      </motion.button>
    })}</section><section className="card visit-totals"><div><strong>{visits}</strong><small>Buổi tái khám</small></div><div><strong>{app.patient.maintenanceEnabled?'Đã bật':'Chưa bật'}</strong><small>Duy trì</small></div></section></div>
    <div id="phase-results" ref={results}><PhaseResults key={phase?.id ?? ''} phase={phase} notes={app.patient.notes}>
      {phase && <PhaseSchedule patient={app.patient} phase={phase}/>}
    </PhaseResults></div></div>
    <Recent notes={notes} edit/></>
}
