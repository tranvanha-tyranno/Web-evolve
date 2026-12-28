import {useId, useState} from 'react';
import {Activity, ArrowRight, ChevronDown, ChartNoAxesCombined} from 'lucide-react';
import {measurements} from '../domain/results.js';
import {phaseName, phaseOf} from '../domain/catalog.js';
import {fmt} from '../shared/format.js';

const suffix = unit => !unit || /^[°%/]/.test(unit) ? unit : ` ${unit}`;
const reading = (point, unit) => point.value + suffix(unit);
const format = n => String(n).replace('.', ',');
const scoreScale = unit => /^\/\d+$/.test(unit) ? Number(unit.slice(1)) : 0;

function change({delta, unit, points}) {
  if (points.length === 1) return 'Chỉ đo 1 lần';
  if (delta === null) return points[0].value === points.at(-1).value ? 'Không đổi' : 'Đã thay đổi';
  if (delta === 0) return 'Không đổi';
  return `${delta < 0 ? 'Giảm' : 'Tăng'} ${format(Math.abs(delta))}${scoreScale(unit) ? ' điểm' : suffix(unit)}`;
}

function Plot({row}) {
  const fillId = useId();
  const [hover,setHover] = useState(null);
  const {points,unit,label} = row;
  const scale = scoreScale(unit);
  const values = points.map(p => p.number);
  const low = Math.min(...values, scale ? 0 : Infinity);
  const high = Math.max(...values, scale || -Infinity);
  const flat = low === high;
  const coords = values.map((value,i) => [
    points.length === 1 ? 180 : 5 + 350*i/(points.length-1),
    flat ? 58 : 108 - (value-low)*100/(high-low),
  ]);
  const path = coords.map(p=>p.join(',')).join(' ');
  const index = hover ?? points.length-1;
  function inspect(e) {
    const rect=e.currentTarget.getBoundingClientRect();
    const ratio=Math.min(1,Math.max(0,(e.clientX-rect.left)/rect.width));
    setHover(Math.round(ratio*(points.length-1)));
  }
  return <>
    <div className="pain-metric"><strong>{points[index].value}<span>{suffix(unit)}</span></strong>
      <span>{hover === null ? change(row) : fmt(points[index].date)}</span>
    </div>
    <div className="plot">
      <div className="axis"><span>{!flat && format(high)}</span><span>{format(Number(((high+low)/2).toPrecision(8)))}</span><span>{!flat && format(low)}</span></div>
      <div>
        <svg viewBox="0 0 360 118" preserveAspectRatio="none" role="img" aria-label={`${label}: ${points.map(p=>reading(p,unit)).join(', ')}`}
          onPointerLeave={()=>setHover(null)} onPointerCancel={()=>setHover(null)} onPointerMove={inspect} onPointerDown={inspect}>
          <defs><linearGradient id={fillId} x2="0%" y2="100%"><stop stopColor="currentColor" stopOpacity=".28"/><stop offset="100%" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
          {[8,58,108].map(y=><path key={y} d={`M5 ${y}H355`} stroke="var(--control)" strokeDasharray="3 5"/>)}
          {points.length>1 && <><polygon points={`5,108 ${path} 355,108`} fill={`url(#${fillId})`}/><polyline points={path} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="3"/></>}
          {coords.map(([cx,cy],i)=><circle key={i} cx={cx} cy={cy} r={i===index?5:3} stroke="currentColor" strokeWidth="2" fill={i===index?'currentColor':'var(--paper)'}/>)}
        </svg>
        <div className="dates"><span>{fmt(points[0].date)}</span>{points.length>1 && <span>{fmt(points.at(-1).date)}</span>}</div>
      </div>
    </div>
  </>;
}

function Readings({row}) {
  return <ol className="readings">{row.points.map((point,i)=><li key={i}>
    <time dateTime={point.date}>{fmt(point.date)}</time><strong>{reading(point,row.unit)}</strong>
  </li>)}</ol>;
}

export function OverviewResults({notes}) {
  const [selected,setSelected] = useState('nprs');
  const rows = measurements(notes);
  const row = rows.find(r=>r.key===selected) || rows[0];
  return <section className="card pain-panel">
    <h3><Activity/>Chỉ số theo dõi<small>Toàn đợt</small></h3>
    {!row ? <p className="empty">Chưa ghi nhận điểm đau hoặc kết quả đo.</p> : <>
      <select aria-label="Chọn chỉ số" value={row.key} onChange={e=>setSelected(e.target.value)}>
        {rows.map(r=><option key={r.key} value={r.key}>{r.unit && r.key!=='nprs' && `(${r.unit}) `}{r.label}</option>)}
      </select>
      {row.numeric ? <Plot key={row.key} row={row}/> : <>
        <div className="text-reading"><strong>{reading(row.points.at(-1),row.unit)}</strong><small>{fmt(row.points.at(-1).date)} · {change(row)}</small></div>
        {row.points.length>1 && <Readings key={row.key} row={row}/>}
      </>}
    </>}
  </section>;
}

function ResultRow({row,initial}) {
  const [open,setOpen] = useState(initial);
  const {points,unit,label} = row;
  return <details className="result-row" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>
      <span className="result-name">{label}</span>
      <span className="result-values">{points.length>1 && <><span>{reading(points[0],unit)}</span><ArrowRight size={16}/></>}
        <strong>{reading(points.at(-1),unit)}</strong>
      </span>
      <span className="result-change">{change(row)}</span><ChevronDown size={18}/>
    </summary>
    {open && <div className="result-detail">
      {row.numeric && points.length>1 && <Plot row={row}/>}
      <Readings row={row}/>
    </div>}
  </details>;
}

export function PhaseResults({notes,phase,children}) {
  const rows = measurements(notes,phase?.id);
  const number = phase && phaseOf(phase)+1;
  const done = phase?.status==='Hoàn thành';
  return <section className="card results-card">
    <div className="sectionhead">
      <div aria-live="polite">
        <span className="eyebrow">{number ? `Giai đoạn ${number}` : 'Kết quả đo'}</span>
        <h3>{phase ? phaseName(phase.name) : 'Toàn đợt điều trị'}</h3>
        {children}
      </div>
      {phase && <button className="small soft" data-click="enter" data-arg="phase" data-second={done?'history':'follow'} data-third={phase.id}>
        {done?'Lịch sử giai đoạn':'Ghi tái khám'}<ArrowRight/>
      </button>}
    </div>
    {rows.length ? <>
      <div className="result-legend"><ChartNoAxesCombined size={18}/> Lần đo đầu → gần nhất · Chọn chỉ số để xem từng lần đo</div>
      {rows.map((row,i)=><ResultRow key={row.key} row={row} initial={!phase && i===0}/>)}
    </> : <p className="empty">{phase ? 'Chưa có kết quả đo trong giai đoạn này.' : 'Chưa ghi nhận điểm đau hoặc kết quả đo.'}</p>}
  </section>;
}
