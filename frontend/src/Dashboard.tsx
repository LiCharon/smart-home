import {lazy,Suspense,useEffect,useMemo,useState} from 'react'
import {AirVent,Box,ChevronRight,DoorOpen,Droplets,House,Lightbulb,Maximize2,Moon,PanelsTopLeft,PencilRuler,Power,Sun,Thermometer} from 'lucide-react'
import {date,label,report,summary,useHome,type Config,type Device,type Plan,type Room} from './model'
import {regions} from './geometry'
import {useCommand} from './Devices'
import {startScene} from './Scenes'
import './dashboard.css'

const Viewer=lazy(()=>import('./Viewer'))
const sceneStyle:Record<string,[typeof House,string]>={
 home:[House,'联动'],away:[DoorOpen,'关闭设备'],sleep:[Moon,'调节']
}
const symbols:Record<string,typeof House>={lamp:Lightbulb,ac:AirVent,curtain:PanelsTopLeft,sensor:Thermometer}
const keyOf=(d:Device)=>d.furnitureId||d.id

function Readings({cfg,open}:{cfg:Config,open:()=>void}){
 const env=useHome(s=>s.snap.environment)
 const [now,tick]=useState(()=>Date.now())
 useEffect(()=>{
  if(!env.time)return
  const timer=setInterval(()=>tick(Date.now()),1000)
  return()=>clearInterval(timer)
 },[env.time])
 const issue=!env.time?'采集环境读数':!env.online?'读数无效 · 重新采样':now/1000-env.time>cfg.automation.maxAge?'读数过期 · 重新采样':''
 return <button className="readings" onClick={open} title={env.time?'采样时间 '+date(env.time):'前往场景与环境'}>
 {issue?<span><Thermometer/>{issue}<ChevronRight/></span>:<>
 <span><Thermometer/>{env.indoor} °C</span><span><Droplets/>{env.humidity}%</span><span><Sun/>{env.lux} lx</span></>}
 </button>
}

function Card({d,name,active,select}:{d:Device,name:string,active:boolean,select:()=>void}){
 const Icon=symbols[d.type]||Box
 const {busy,send,current}=useCommand(d)
 const failed=current&&['failed','timeout','interrupted'].includes(current.status)
 const description=!d.online||d.sync?summary(d):busy?'执行中':failed?label[current.status]+' · '+summary(d):
 d.type==='lamp'&&d.state.power?'亮度 '+summary(d):d.type==='curtain'?'开度 '+summary(d):
 d.type==='sensor'&&d.state.indoor==null?'待采样':summary(d)
 return <div className={'appliance '+d.type+(active?' chosen':'')}>
 <button className="pick" aria-pressed={active} onClick={select} title={name+' · '+(current?.reason||description)}>
 <i><Icon/></i><span><b>{name}</b><small className={!d.online||d.sync||failed?'warning':''}>{description}</small></span></button>
 {typeof d.state.power==='boolean'&&<button role="switch" aria-checked={d.state.power} aria-label={name+'开关'}
 disabled={busy||!d.online} onClick={()=>{select();send('power',!d.state.power)}}><Power/></button>}
 </div>
}

function Quick({d,name,cfg,details}:{d:Device,name:string,cfg:Config,details:()=>void}){
 const {busy,current,send}=useCommand(d)
 const cap=['brightness','temperature','opening'].find(k=>k in d.state)
 const limits=cap&&cfg.capabilities[d.type][cap]
 const range=Array.isArray(limits)&&typeof limits[0]==='number'?limits as number[]:null
 const step=cap==='temperature'?1:5
 const value=cap?Number(d.state[cap]):0
 return <div className="quick">
 <div className="row"><b title={name}>{name}</b><small aria-live="polite">{!d.online?'离线':d.sync?'超时 · 待同步':busy?'执行中':current?.reason||date(d.updated)+' 更新'}</small>
 <button onClick={details}>控制与历史<ChevronRight/></button></div>
 {cap&&range?<div className="adjust"><span>{label[cap].split(' ')[0]} {value}{cap==='temperature'?'°C':'%'}</span>
 <button aria-label={'减少'+cap} disabled={busy||!d.online||value<=range[0]} onClick={()=>send(cap,Math.max(range[0],value-step))}>−</button>
 <meter min={range[0]} max={range[1]} value={value} aria-label={label[cap]}/>
 <button aria-label={'增加'+cap} disabled={busy||!d.online||value>=range[1]} onClick={()=>send(cap,Math.min(range[1],value+step))}>+</button></div>:
 <p>室温 {d.state.indoor??'—'} °C　湿度 {d.state.humidity??'—'} %</p>}
 </div>
}

type Props={plan:Plan,cfg:Config,rooms:Room[],selected?:Device,pick:(key:string)=>void,begin:()=>void,expand:()=>void,details:()=>void,scenes:(id?:string)=>void}
export function Dashboard({plan,cfg,rooms,selected,pick,begin,expand,details,scenes}:Props){
 const {devices,eventId}=useHome(s=>s.snap)
 const [room,filter]=useState(''),[starting,lock]=useState(false)
 const area=useMemo(()=>regions(plan.walls).reduce((a,f)=>a+f.area,0),[plan.walls])
 const shown=devices.filter(d=>!room||d.room===room)
 function displayName(d:Device){
  const prefix=rooms.find(r=>r.id===d.room)?.name||''
  return (d.name.startsWith(prefix)?d.name:prefix+d.name)+(d.furnitureId?'':' · 未布放')
 }
 const active=shown.find(d=>d.id===selected?.id)||shown[0]
 const lights=devices.filter(d=>d.type==='lamp'&&d.online&&!d.sync&&d.state.power).length
 function select(key:string){
  const d=devices.find(v=>v.furnitureId===key)
  if(d){pick(key);if(room&&room!==d.room)filter(d.room)}
 }
 async function launch(key:string){
  lock(true)
  try{scenes((await startScene(key)).runId)}catch(e){report(e)}finally{lock(false)}
 }
 return <div className="dashboard"><div className="house">
 <div className="welcome"><div><h1>我的家</h1><small>{eventId<0?'同步设备中…':rooms.length+' 个房间　·　'+devices.filter(d=>d.online).length+' / '+devices.length+' 台设备在线'}</small></div>
 <Readings cfg={cfg} open={()=>scenes()}/><span className="lit"><Lightbulb/>{lights} 盏灯亮着</span>
 <button onClick={begin}><PencilRuler/>编辑布局</button></div>
 <div className="roomTabs">{[{id:'',name:'全屋'},...rooms].map(r=><button key={r.id} aria-pressed={room===r.id} onClick={()=>filter(r.id)}>{r.name}</button>)}</div>
 <div className="overview">
 <div className="spaceView"><div className="row"><Box/><b>空间预览</b>{area>0&&<small title="按墙体中心线估算">{Number(area.toFixed(2))} m²</small>}
 <button aria-label="展开三维空间" onClick={()=>{if(active)pick(keyOf(active));expand()}}><Maximize2/></button></div>
 {plan.walls.length||plan.furniture.length?<Suspense fallback={<p>正在载入三维空间…</p>}><Viewer plan={plan} types={cfg.furniture} selected={active?.furnitureId||''} select={select}/></Suspense>:
 <div className="emptyHouse"><House/><p>还没有布置户型</p><button onClick={begin}>开始建图</button></div>}</div>
 <div className="controls">
 <h2>一键场景<button onClick={()=>scenes()}>场景记录<ChevronRight/></button></h2>
 <div className="sceneGrid">{Object.entries(cfg.scenes).map(([k,v])=>{
 const [Icon,hint]=sceneStyle[k]||[House,'执行场景']
 const scope=v.room||'全屋'
 return <button key={k} className={k} disabled={starting} onClick={()=>launch(k)} aria-label={v.name} title={'执行范围 · '+scope}><i><Icon/></i><span><b>{v.name}</b><small>{scope} · {hint}</small></span></button>
 })}</div>
 <h2>智能设备 <small>{shown.length}</small></h2>
 {shown.length?<div className="appliances">{shown.map(d=><Card key={d.id} d={d} name={displayName(d)} active={active===d} select={()=>pick(keyOf(d))}/>)}</div>:
 <p>{eventId<0?'正在同步…':'这里还没有设备，可在编辑布局中添加。'}</p>}
 {active&&<Quick key={active.id} d={active} name={displayName(active)} cfg={cfg} details={()=>{pick(keyOf(active));details()}}/>}
 </div></div></div></div>
}
