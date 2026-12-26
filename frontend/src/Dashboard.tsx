import {lazy,Suspense,useMemo,useState} from 'react'
import {WashingMachine,Tv,Wind,AirVent,Box,ChevronRight,DoorOpen,Droplets,House,Lightbulb,Maximize2,Moon,LockKeyhole,LockKeyholeOpen,PanelsTopLeft,Droplet,PencilRuler,Power,Refrigerator,Sun,Sunset,Thermometer} from 'lucide-react'
import {date,entranceLabel,label,report,sampleDate,sceneScope,summary,useHome,type Config,type Device,type Plan,type Room} from './model'
import {regions} from './geometry'
import {DeviceSettings,DeviceTakeover,useCommand} from './Devices'
import {startScene} from './Scenes'
import './dashboard.css'

const Viewer=lazy(()=>import('./Viewer'))
const sceneStyle:Record<string,[typeof House,string]>={
 home:[House,'迎宾照明'],away:[DoorOpen,'节能'],evening:[Sunset,'19:00–20:00'],sleep:[Moon,'低亮暖光']
}
const symbols:Record<string,typeof House>={'water-heater':Thermometer,'bath-heater':AirVent,exhaust:Wind,'smart-toilet':Droplets,'towel-warmer':Thermometer,washer:WashingMachine,purifier:Wind,'smart-tv':Tv,lamp:Lightbulb,ac:AirVent,curtain:PanelsTopLeft,sensor:Thermometer,fridge:Refrigerator,humidifier:Droplet,dehumidifier:Droplets}
const category:Record<string,string>={
 lamp:'照明',ac:'空调',curtain:'窗帘',sensor:'环境',humidifier:'环境',dehumidifier:'环境',purifier:'环境',
 'water-heater':'卫浴','bath-heater':'卫浴',exhaust:'卫浴','smart-toilet':'卫浴','towel-warmer':'卫浴'
}
const group=(d:Device)=>category[d.type]||'家电'
const keyOf=(d:Device)=>d.furnitureId||d.id

function Readings({open,admin}:{open:()=>void,admin:boolean}){
 const env=useHome(s=>s.snap.environment)
 const issue=!env.time?(admin?'采集环境读数':'暂无环境读数'):!env.online?'读数无效':''
 return <button className="readings" onClick={open} title="前往场景与环境">
 {issue?<span className="readingMetric"><Thermometer/>{issue}<ChevronRight/></span>:
 <span className="readingValues">
  <span className="readingMetric"><Thermometer/>{env.indoor} °C</span>
  <span className="readingMetric"><Droplets/>{env.humidity}%</span>
  <span className="readingMetric"><Sun/>{env.lux} lx</span>
 </span>}
 {env.time&&<small className="readingsTime">上次采样 {sampleDate(env.time)}</small>}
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
 const rules=cfg.capabilities[d.type]
 const hasSettings=Object.keys(rules).some(cap=>cap!=='power')
 return <div className="quick">
 <div className="row"><b title={name}>{name}</b><small aria-live="polite">{!d.online?'离线':d.sync?'超时 · 待同步':busy?'执行中':current?.reason||date(d.updated)+' 更新'}</small>
 <button onClick={details}>控制与历史<ChevronRight/></button></div>
 {hasSettings?<DeviceSettings d={d} rules={rules} disabled={busy||!d.online} send={send}/>:<p>{summary(d)}</p>}
 <DeviceTakeover d={d} rules={rules}/>
 </div>
}

type Props={plan:Plan,cfg:Config,rooms:Room[],selected?:Device,pick:(key:string)=>void,begin?:()=>void,expand:()=>void,details:()=>void,scenes:(id?:string)=>void,doorControls:()=>void}
export function Dashboard({plan,cfg,rooms,selected,pick,begin,expand,details,scenes,doorControls}:Props){
 const {devices,eventId,controls,rule,commands}=useHome(s=>s.snap)
 const entrance=plan.furniture.some(o=>o.id==='entry')
 const [room,filter]=useState(''),[starting,lock]=useState(false)
 const area=useMemo(()=>regions(plan.walls).reduce((a,f)=>a+f.area,0),[plan.walls])
 const [tab,choose]=useState('常用')
 const scoped=devices.filter(d=>!room||d.room===room)
 const groups=Array.from(new Set(scoped.map(group)))
 const current=groups.includes(tab)||tab==='常用'?tab:'全部'
 const recent=commands.filter(c=>c.source==='manual'&&c.status==='success').map(c=>c.device)
 const rank=(d:Device)=>recent.includes(d.id)?recent.indexOf(d.id):recent.length+(d.furnitureId?0:1)
 const shown=current==='常用'?[...scoped].sort((a,b)=>rank(a)-rank(b)).slice(0,6):
  current==='全部'?scoped:scoped.filter(d=>group(d)===current)
 function displayName(d:Device){
  const prefix=rooms.find(r=>r.id===d.room)?.name||''
  return (d.name.startsWith(prefix)?d.name:prefix+d.name)+(d.furnitureId?'':' · 未布放')
 }
 const active=shown.find(d=>d.id===selected?.id)||shown[0]
 const lights=devices.filter(d=>d.type==='lamp'&&d.online&&!d.sync&&d.state.power).length
 function select(key:string){
  const d=devices.find(v=>v.furnitureId===key)
  if(d){pick(key);if(!shown.includes(d))choose('全部');if(room&&room!==d.room)filter(d.room)}
 }
 async function launch(key:string){
  lock(true)
  try{scenes((await startScene(key)).runId)}catch(e){report(e)}finally{lock(false)}
 }
 return <div className="dashboard"><div className="house">
 <div className="welcome"><div><h1>我的家 {!!rule.away&&<small className="awayMark">离家中 · 自动调节已暂停</small>}</h1><small>{eventId<0?'同步设备中…':rooms.length+' 个房间　·　'+devices.filter(d=>d.online).length+' / '+devices.length+' 台设备在线'}</small>
 {entrance&&<button className="homeDoor" type="button" data-open={controls?.door} onClick={doorControls}>
 {controls?.door?<LockKeyholeOpen/>:<LockKeyhole/>}入户门 · {entranceLabel(controls?.door)}
 </button>}</div>
 <Readings open={()=>scenes()} admin={!!begin}/><span className="lit"><Lightbulb/>{lights} 盏灯亮着</span>
 {begin&&<button onClick={begin}><PencilRuler/>编辑布局</button>}</div>
 <div className="roomTabs">{[{id:'',name:'全屋'},...rooms].map(r=><button key={r.id} aria-pressed={room===r.id} onClick={()=>{filter(r.id);choose(r.id?'全部':'常用')}}>{r.name}</button>)}</div>
 <div className="overview">
 <div className="spaceView"><div className="row"><Box/><b>空间预览</b>{area>0&&<small title="按墙体中心线估算">{Number(area.toFixed(2))} m²</small>}
 <button aria-label="展开三维空间" onClick={()=>{if(active)pick(keyOf(active));expand()}}><Maximize2/></button></div>
 {plan.walls.length||plan.furniture.length?<Suspense fallback={<p>正在载入三维空间…</p>}><Viewer plan={plan} types={cfg.furniture} selected={active?.furnitureId||''} select={select}/></Suspense>:
 <div className="emptyHouse"><House/><p>还没有布置户型</p>{begin&&<button onClick={begin}>开始建图</button>}</div>}</div>
 <div className="controls">
 <h2>一键场景<button onClick={()=>scenes()}>场景记录<ChevronRight/></button></h2>
 <div className="sceneGrid">{Object.entries(cfg.scenes).filter(([,v])=>!v.steps).map(([k,v])=>{
 const [Icon,hint]=sceneStyle[k]||[House,'执行场景']
 const scope=sceneScope(k,v)
 return <button key={k} className={k} disabled={starting} onClick={()=>launch(k)} aria-label={v.name} title={'执行范围 · '+scope}><i><Icon/></i><span><b>{v.name}</b><small>{scope} · {hint}</small></span></button>
 })}</div>
 <h2>智能设备 <small>{shown.length} / {scoped.length}</small></h2>
 {!!scoped.length&&<div className="deviceTabs" role="group" aria-label="设备分类">
 {['常用','全部',...groups].map(g=><button key={g} aria-pressed={current===g} onClick={()=>choose(g)}
 title={g==='常用'?'优先显示最近手动控制成功的设备，最多 6 台':undefined}>
 {g}{g!=='常用'&&<span>{g==='全部'?scoped.length:scoped.filter(d=>group(d)===g).length}</span>}</button>)}
 </div>}
 {shown.length?<div className="appliances">{shown.map(d=><Card key={d.id} d={d} name={displayName(d)} active={active===d} select={()=>pick(keyOf(d))}/>)}</div>:
 <p>{eventId<0?'正在同步…':'这里还没有设备，可在编辑布局中添加。'}</p>}
 {active&&<Quick key={active.id} d={active} name={displayName(active)} cfg={cfg} details={()=>{pick(keyOf(active));details()}}/>}
 </div></div></div></div>
}
