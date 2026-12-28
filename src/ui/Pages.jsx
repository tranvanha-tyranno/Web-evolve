import {useState} from 'react';
import {Settings2,Route,FileText,PencilLine,DatabaseBackup,Upload,Download,Save,Trash2} from 'lucide-react';
import {types,phaseOf,phaseName} from '../domain/catalog.js';
import {fmt} from '../shared/format.js';
import {titleFor} from './history.js';
import {toast} from './dom.js';

const tabs=[['follow','Tái khám'],['assess','Đánh giá'],['end','Báo cáo'],['history','Lịch sử giai đoạn']];
export function PhaseBar({app}) {
  const ph=app.currentPhase();
  const showTabs=!['programs','tracking'].includes(app.sub);
  return <section className="phasebar card"><div className="sectionhead"><div className="row">
    <select id="stage" aria-label="Chọn giai đoạn" data-change="selectPhase" defaultValue={ph.id} key={ph.id}>{app.phases().map(z=><option key={z.id} value={z.id}>{phaseOf(z)>=0?`${phaseOf(z)+1}. `:''}{phaseName(z.name)}</option>)}</select><span className="status">{ph.status}</span></div>
    <div className="row"><button data-click="phaseSettings" aria-label="Mục tiêu / trạng thái" title="Mục tiêu / trạng thái"><Settings2/><span>Mục tiêu</span></button><button data-click="openPlan"><Route/>Lộ trình</button>{ph.status!=='Đang thực hiện'&&<button data-click="activatePhase">{ph.status==='Hoàn thành'?'Mở lại':'Bắt đầu giai đoạn'}</button>}</div></div>
    {showTabs&&<nav className="phase-nav" aria-label="Giai đoạn điều trị">{tabs.map(([id,name])=><button key={id} aria-label={name} aria-current={app.sub===id?'page':'false'} data-click="enter" data-arg="phase" data-second={id}>{id==='history'?<>Lịch sử<span>giai đoạn</span></>:name}</button>)}</nav>}
  </section>
}

export function HistoryPage({app}) {
  const [filter,setFilter]=useState('');
  const phase=app.tab==='phase'?app.currentPhase().id:null;
  const notes=app.notes().filter(n=>(!phase||n.phase===phase)&&(!filter||filter===n.type));
  return <><div className="sectionhead"><h2>{phase?'Lịch sử giai đoạn':'Lịch sử điều trị'}</h2><select aria-label="Lọc ghi chú" id="filter" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Tất cả ghi chú</option>{types.map(type=><option key={type} value={type}>{titleFor({type})}</option>)}</select></div>
  <section className="card" id="notelist">{notes.map(n=><article key={n.id} className="record"><div><small>{fmt(n.date)} · {n.physio}{Number.isInteger(n.pain)?` · NPRS ${n.pain}/10`:''}</small><h3>{titleFor(n)}</h3><p>{n.feedback||n.assessment||n.phaseName}</p></div><div className="row"><button className="soft" data-click="editNote" data-arg={n.id}><PencilLine/>Mở</button><button className="pdf" data-click="showReport" data-arg={n.id}><FileText/>PDF</button></div></article>)}{!notes.length&&<p className="empty">Chưa có ghi chú.</p>}</section></>
}

export function Profile({app,render,auth}) {
  const p=app.patient;
  const canDelete=auth?.isServer && auth?.user?.role==='admin' && app.data.patients.length>1;
  function save(e){
    e.preventDefault();
    try {
      app.savePatient(Object.fromEntries(new FormData(e.currentTarget)),true);
      if(!app.stored)return;
      app.leaveEdit();render();toast('Đã lưu hồ sơ');
    }catch(error){toast(error.message)}
  }
  async function remove(){
    if(!confirm(`Xóa vĩnh viễn hồ sơ "${p.name}" (${p.id})? Hành động này không thể hoàn tác.`))return;
    await auth.deletePatient(p.id);
  }
  return <><div className="sectionhead"><h2>Sửa hồ sơ</h2></div><form className="card profile-form" onSubmit={save}>
    <div className="grid2"><label>Tên hiển thị<input required name="name" defaultValue={p.name}/></label><label>Mã hồ sơ<input readOnly name="code" defaultValue={p.id}/></label>
    <label>Ngày bắt đầu<input type="date" name="start" defaultValue={p.start}/></label><label>Kỹ thuật viên<input name="therapist" defaultValue={p.therapist}/></label>
    <label>Tình trạng<input name="condition" defaultValue={p.condition}/></label><label>Trạng thái<select defaultValue={p.status} name="status">{['Đang điều trị','Tạm ngưng','Đã kết thúc'].map(v=><option key={v}>{v}</option>)}</select></label></div>
    <label>Mục tiêu chức năng<textarea name="goals" defaultValue={p.goals}/></label><footer>{canDelete && <button type="button" className="danger profile-delete" onClick={remove}><Trash2/>Xóa hồ sơ</button>}<button type="button" data-click="leaveEdit">Hủy</button><button className="primary"><Save/>Lưu hồ sơ</button></footer></form></>
}

export function Backup({app,auth}) {
  const isServer = Boolean(auth?.isServer);
  const canRestore = !isServer || auth?.user?.role === 'admin';
  return <><div className="sectionhead"><h2>Sao lưu</h2></div><section className="card backup-page"><div className="tool-mark"><DatabaseBackup size={34}/></div><h3>{app.data.patients.length} hồ sơ {isServer?'trên máy chủ':'trên thiết bị'}</h3><p className="muted">Bản sao JSON gồm toàn bộ hồ sơ và bản nháp.{!canRestore?' Chỉ quản trị viên mới có thể khôi phục dữ liệu máy chủ.':''}</p>
    {isServer&&<small>Thư viện tài liệu dùng chung được lưu riêng trên máy chủ, không nằm trong tệp JSON.</small>}
    <div className="row"><button className="primary" data-click="backup"><Download/>Xuất JSON</button>{canRestore && <button className="soft" data-click="chooseBackup"><Upload/>Nhập bản sao</button>}</div></section></>
}
