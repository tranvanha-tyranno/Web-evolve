import {useLayoutEffect, useRef, useState} from 'react';
import {motion, MotionConfig} from 'motion/react';
import {LayoutDashboard,ClipboardPlus,Activity,ClipboardCheck,History,Dumbbell,CalendarCheck,ChartSpline,FileDown,UserRoundPen,DatabaseBackup,Menu,PanelLeftClose,PanelLeftOpen,X,UsersRound,ChevronDown,Sun,Moon,ShieldCheck,LogOut,Sparkles} from 'lucide-react';
import {patientName,initials} from './patients.js';
import {isSamplePatient} from '../domain/catalog.js';
import {Dashboard,Progress} from './Dashboard.jsx';
import {Editor} from './Editor.jsx';
import {PhaseBar,HistoryPage,Profile,Backup} from './Pages.jsx';
import {Programs,Tracking} from './Exercises.jsx';
import {Admin} from './Admin.jsx';
import {AiChat} from './AiChat.jsx';
import {Library} from 'lucide-react';
import {Documents} from './Documents.jsx';

const baseRoutes = [
  ['Hồ sơ', [
    ['overview','Tổng quan',LayoutDashboard,Dashboard],
    ['initial','Khám ban đầu',ClipboardPlus,Editor],
    ['phase','Điều trị',Activity,Editor],
    ['discharge','Kết thúc',ClipboardCheck,Editor],
    ['all','Lịch sử',History,HistoryPage],
  ]],
  ['Phục hồi', [
    ['programs','Bài tập',Dumbbell,Programs],
    ['tracking','Theo dõi',CalendarCheck,Tracking],
    ['progress','Tiến trình điều trị',ChartSpline,Progress],
  ]],
  ['Quản lý', [
    ['report','Hồ sơ PDF',FileDown,Report],
    ['edit','Sửa hồ sơ',UserRoundPen,Profile],
    ['backup','Sao lưu',DatabaseBackup,Backup],
  ]],
];
const exercisePages = ['programs','tracking'];

function routesFor(auth) {
  if (!auth?.isServer) return baseRoutes;
  const extra = [['documents','Thư viện tài liệu',Library,Documents],['ai', 'Trợ lý AI', Sparkles, AiChat]];
  if (auth?.user?.role === 'admin') {
    extra.push(['admin', 'Quản trị', ShieldCheck, Admin]);
  }
  return baseRoutes.map(([heading, items]) =>
    heading === 'Quản lý' ? [heading, [...items, ...extra]] : [heading, items],
  );
}

// The A4 renderer owns only this subtree, including native print and download events.
function Report({reports}) {
  useLayoutEffect(()=>{reports.render()},[reports]);
  return <div id="report-preview"/>;
}

function Brand(){return <div className="brand"><img src="evolve-logo.png" alt=""/><div>evolve<span>.</span><small>PHYSIOTHERAPY</small></div></div>}

function SidebarFooter({auth}) {
  if (!auth?.isServer) return <small className="sidebar-end"><i/>Chế độ ngoại tuyến</small>;
  const syncLabel = auth.syncState === 'saving'
    ? 'Đang lưu máy chủ…'
    : auth.syncState === 'error'
      ? 'Lỗi đồng bộ'
      : auth.syncState === 'conflict'
        ? 'Cần tải lại dữ liệu'
        : 'Đã đồng bộ máy chủ';
  return <div className="sidebar-end"><div className="sidebar-user"><div className="sidebar-user-meta"><strong>{auth.user?.label || 'Tài khoản'}</strong><span>{syncLabel}</span></div><button type="button" className="sidebar-logout" title="Đăng xuất" aria-label="Đăng xuất" data-click="logout"><LogOut size={19}/><span>Đăng xuất</span></button></div></div>;
}

function Navigation({routes,active,close,auth}) {
  return <><Brand/><nav className="tabs" aria-label="Hồ sơ điều trị">{routes.map(([heading,items])=><div key={heading}><small>{heading}</small>{items.map(([id,label,Icon])=>{
      const isExercise=exercisePages.includes(id);
      return <button key={id} title={label} aria-label={label} aria-current={id===active?'page':'false'} data-click="enter" data-arg={isExercise?'phase':id} data-second={isExercise?id:undefined} onClick={close}>
       {id===active && <motion.i className="selected-tab" layoutId={`nav-active-${id}`} transition={{type:'spring',stiffness:520,damping:40}}/>}
      <Icon size={21}/><span>{label}</span>
    </button>
  })}</div>)}</nav><SidebarFooter auth={auth}/></>
}

function MobileNavigation({routes,active,close,auth}) {
  return <><Brand/><nav className="tabs" aria-label="Hồ sơ điều trị">{routes.map(([heading,items])=><div key={heading}><small>{heading}</small>{items.map(([id,label,Icon])=>{
    const isExercise=exercisePages.includes(id);
    return <button key={id} title={label} aria-label={label} aria-current={id===active?'page':'false'} data-click="enter" data-arg={isExercise?'phase':id} data-second={isExercise?id:undefined} onClick={close}>
      {id===active && <span className="selected-tab"/>}<Icon size={21}/><span>{label}</span>
    </button>
  })}</div>)}</nav><SidebarFooter auth={auth}/></>
}

function Header({patient,compact,toggle,open}) {
  const bar=useRef(null);
  useLayoutEffect(()=>{
    const observer=new ResizeObserver(()=>document.documentElement.style.setProperty('--header-height',`${bar.current.offsetHeight}px`));
    observer.observe(bar.current);
    return ()=>observer.disconnect();
  },[]);
  const age=patient.name.match(/\((\d+ tuổi)\)$/)?.[1];
  return <header className="top" ref={bar}><div className="bar">
    <button id="menu" className="bare" aria-label="Mở menu" onClick={open}><Menu/></button>
    <button className="bare collapse" aria-label={compact?'Mở rộng menu':'Thu gọn menu'} onClick={toggle}>{compact?<PanelLeftOpen/>:<PanelLeftClose/>}</button>
    <div id="profile"><div className="portrait">{patient.id==='EV-DEMO-FOOTBALL'?<img src="assets/minh.svg" alt=""/>:initials(patient)}</div><div className="identity"><h1>{patientName(patient)}{age && <span>, {age}</span>}{isSamplePatient(patient) && <em className="sample-pill">Mẫu</em>}</h1><small>{patient.id}</small></div></div>
    <button className="patients-btn soft" aria-label="Danh sách bệnh nhân" title="Đổi hồ sơ" data-click="patientsDialog"><UsersRound size={20}/><span>Đổi hồ sơ</span><ChevronDown size={16}/></button>
    <button className="bare" aria-label="Giao diện" id="theme" data-click="themePicker"><Sun/><Moon/></button>
  </div></header>
}

export function Shell({app,reports,render,blocked,auth}) {
  const [compact,setCompact]=useState(false);
  const menu=useRef(null);
  const routes=routesFor(auth);
  const links=routes.flatMap(([,items])=>items);
  const active=app.tab==='phase'&&exercisePages.includes(app.sub)?app.sub:app.tab;
  const [,label,,Component]=links.find(([key])=>key===active) || links[0];
  const Page=active==='phase' && app.sub==='history'?HistoryPage:Component;
  const pageKey=[app.patient.id,active,app.sub,app.reportId,app.tab==='phase'?app.currentPhase()?.id:''].join('|');
  useLayoutEffect(()=>{
    document.title=`${label} · Evolve`;
    window.scrollTo(0,0);
    const current=document.querySelector('#context [aria-current=page]');
    current?.scrollIntoView({block:'nearest'});
  },[pageKey,label]);
  return <MotionConfig reducedMotion="user"><div className={`app ${compact?'is-compact':''}`}>
    <Header patient={app.patient} compact={compact} toggle={()=>setCompact(c=>!c)} open={()=>menu.current.showModal()}/>
    <aside id="context" className="noprint"><Navigation routes={routes} active={active} auth={auth}/></aside>
    <dialog className="drawer left menu-panel" ref={menu} aria-label="Menu" onClick={e=>{if(e.clientX>e.currentTarget.getBoundingClientRect().right)menu.current.close()}}>
      <button className="bare close" aria-label="Đóng menu" onClick={()=>menu.current.close()}><X/></button>
      <MobileNavigation routes={routes} active={active} close={()=>menu.current.close()} auth={auth}/>
    </dialog>
    <main className="content" id="content">
      {blocked && <div className="notice noprint" role="alert">Không đọc được hồ sơ. Bản mẫu tạm thời không lưu thay đổi. Hãy nhập bản sao.</div>}
      {auth?.conflict && <div className="notice sync-banner noprint" role="alert"><span>Dữ liệu đã thay đổi ở phiên làm việc khác.</span><button type="button" className="small primary" onClick={auth.reloadFromServer}>Tải lại dữ liệu mới</button></div>}
      {app.tab==='phase' && <PhaseBar app={app}/>}
      <div id="view" key={pageKey} className="page-enter"><Page app={app} reports={reports} render={render} auth={auth} key={Page===Editor?app.draft.id:active}/></div>
    </main>
  </div></MotionConfig>
}
