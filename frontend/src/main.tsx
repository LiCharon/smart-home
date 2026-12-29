import {lazy,Suspense,useState,useEffect,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {LogOut,Trash2} from 'lucide-react'
import {Studio} from './Studio'
import {thumbs} from './pics'
import mark from './qiju.svg'
import {Board} from './Plan'
import {DevicePanel} from './Devices'
import {Scenes} from './Scenes'
import {api,channel,date,empty,entranceLabel,id,report,roleNames,summary,useHome,type Config,type Member,type Plan,type Room,type Session} from './model'
import {Inventory,blankFilters} from './Inventory'
import {Login} from './Login'
import './style.css'
import {Dashboard} from './Dashboard'
import {Members} from './Members'
import {Configuration} from './Configuration'
import {Audit} from './Audit'
import {LanguageControl} from './LanguageControl'
import {Guest} from './Guest'
import {HouseholdControls} from './HouseholdControls'

const Viewer=lazy(()=>import('./Viewer'))
const pages=['平面图','三维空间','物品清单','场景与环境']
const home=pages.length
const management=home+1
const configuration=home+2
const controls=home+3
const auditPage=home+4
function Home({demo,member,exit,onRevoked}:{demo:boolean,member:Member,exit:()=>void,onRevoked:()=>void}){
 const admin=member.role==='admin'
 const [cfg,configure]=useState<Config>(),[rooms,setRooms]=useState<Room[]>([]),[room,setRoom]=useState('living-room')
 const [plan,set]=useState<Plan>(empty),[base,commit]=useState<Plan>(empty),[past,undo]=useState<Plan[]>([]),[future,redo]=useState<Plan[]>([])
 const [page,go]=useState(0),[selected,pick]=useState(''),[edit,editing]=useState(false)
 const [run,showRun]=useState('')
 function scenes(key=''){showRun(key);go(3)}
 const [filters,setFilters]=useState(blankFilters),[saving,lock]=useState(false)
 const snap=useHome(s=>s.snap),online=useHome(s=>s.online)
 const dirty=base!==plan
 const chosen=plan.furniture.find(o=>o.id===selected)
 const selectedDevice=snap.devices.find(d=>d.id===(chosen?.deviceId||selected))
 function load(p:Plan){
  set(p);commit(p);undo([]);redo([]);go(p.version||!admin?home:0);editing(admin&&!p.version);pick(p.furniture.find(i=>i.deviceId)?.id||'')
  api<Room[]>('rooms').then(setRooms).catch(report)
 }
 async function reloadConfig(){configure(await api<Config>('furniture-types'))}
 useEffect(()=>{
  Promise.all([api<Config>('furniture-types'),api<Plan>('floor-plan')]).then(([c,p])=>{configure(c);load(p)}).catch(report)
  return channel(()=>reloadConfig().catch(report))
 },[])
 useEffect(()=>{
  const warn=(e:BeforeUnloadEvent)=>{if(dirty)e.preventDefault()}
  window.addEventListener('beforeunload',warn)
  return()=>{window.removeEventListener('beforeunload',warn)}
 },[dirty])
 function change(next:Plan){if(saving)return;undo([...past.slice(-49),plan]);set(next);redo([])}
 async function save(){
  lock(true)
  try{load(await api<Plan>('floor-plan','PUT',{baseVersion:plan.version,walls:plan.walls,furniture:plan.furniture}))}catch(e){report(e)}finally{lock(false)}
 }
 function imported(p:Plan){
  load(p)
  go(2)
  setFilters(blankFilters)
 }
 function cancel(){
  if(!dirty||confirm('放弃当前草稿并重新加载服务器布局？'))api<Plan>('floor-plan').then(load).catch(report)
 }
 function begin(){go(0);editing(true);pick('')}
 async function newRoom(name:string){
  const existing=rooms.find(r=>r.name===name)
  if(existing){setRoom(existing.id);return}
  const added=await api<Room>('rooms','POST',{id:id(),name})
  setRooms(previous=>[...previous,added])
  setRoom(added.id)
 }
 if(!cfg)return <p>正在加载家庭数据…</p>
 const types=cfg.furniture
 const common={plan,types,select:pick,selected}
 const roomOptions=rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)
 const close=()=>{if(!dirty||confirm('退出会丢弃未保存的修改，确定退出？'))exit()}
 function deviceList():ReactNode{
  return snap.devices.length?snap.devices.map(d=><div key={d.id} className="deviceRow"><button aria-pressed={selectedDevice?.id===d.id} onClick={()=>pick(d.furnitureId||d.id)}>
  {thumbs[d.type]&&<img src={thumbs[d.type]} alt=""/>}<span title={d.name}>{d.name}<small>{rooms.find(r=>r.id===d.room)?.name} · {d.furnitureId?date(d.updated):'未布放'}</small></span><b>{summary(d)}</b></button>
  {admin&&!d.furnitureId&&<button title="永久删除设备" onClick={()=>{if(confirm('确认删除未绑定设备？'))api('devices/'+d.id,'DELETE').catch(report)}}><Trash2/></button>}</div>):<p>保存智能家具后，设备会出现在这里。</p>
 }
 if(edit&&page===0)return <Studio {...{plan,types,selected,pick,room,setRoom,roomOptions,newRoom,change,dirty,save,saving,close}}
  cancel={cancel} inventory={()=>go(2)} manage={()=>go(management)}
  undo={past.length?()=>{set(past.at(-1)!);undo(past.slice(0,-1));redo([...future,plan]);pick('')}:undefined}
  redo={future.length?()=>{set(future.at(-1)!);redo(future.slice(0,-1));undo([...past,plan]);pick('')}:undefined}
  demo={!plan.version&&!dirty&&demo?()=>api<Plan>('demo','POST').then(load).catch(report):undefined}/>
 return <><header className="homeHeader"><div className="brand"><img width="36" src={mark} alt=""/>智能家居系统</div>
 <nav>{!edit&&<button aria-pressed={page===home} onClick={()=>go(home)}>家庭首页</button>}{pages.map((name,i)=><button key={name} aria-pressed={page===i} onClick={()=>{if(edit&&i===1)go(0);else if(i===3)scenes();else go(i)}}>{name}</button>)}
 {!edit&&<LanguageControl devices={snap.devices} powered={snap.controls?.breaker!==false}/>}
 <button aria-pressed={page===controls} onClick={()=>go(controls)}>门锁与总闸</button>
 {admin&&<><button aria-pressed={page===management} onClick={()=>go(management)}>成员管理</button>
 <button aria-pressed={page===configuration} onClick={()=>go(configuration)}>家庭配置</button></>}
 <button aria-pressed={page===auditPage} onClick={()=>go(auditPage)}>操作记录</button></nav>
 <div className="row"><small>{member.username} · {roleNames[member.role]}</small><small>{online?'● 已连接':'正在重连'}</small><button title="退出登录" onClick={close}><LogOut/></button></div></header>
 {page===auditPage?<Audit admin={admin} open={scenes}/>:page===controls?<HouseholdControls admin={admin}/>:page===management&&admin?<Members viewer={member} onRevoked={onRevoked}/>:
 page===configuration&&admin?<Configuration cfg={cfg} rooms={rooms} reload={reloadConfig}/>:
 page===home?<Dashboard {...{plan,cfg,rooms,scenes}} begin={admin?begin:undefined} selected={selectedDevice} pick={pick} expand={()=>go(1)} details={()=>go(0)} doorControls={()=>go(controls)}/>:
 page===3?<Scenes reload={reloadConfig} cfg={cfg} initialRun={run} admin={admin}/>:page===2?
 <Inventory {...{plan,rooms,types,dirty,begin,imported,filters,setFilters,admin}} locate={k=>{begin();pick(k)}}
 control={k=>{editing(false);pick(k);go(0)}}/>:
 <><div className="tools"><b>我的家</b><small>{dirty?'未保存':'版本 '+plan.version}</small>

 <div className="space"/>{admin&&<button className="primary" onClick={begin}>编辑布局</button>}</div>
 <main className={'controlDesk '+(page===1?'viewer':'')}>{page===0&&<aside><h2>设备列表 <small>{snap.devices.length}</small></h2>{deviceList()}</aside>}
 {page===0?<Board {...common} change={change} edit={false} draw={false} add={()=>{}} stop={()=>{}}/>:<Suspense fallback={<p>正在载入三维空间…</p>}><Viewer {...common}/></Suspense>}
 <aside key={selectedDevice?.id}>{selectedDevice?<DevicePanel d={selectedDevice} room={rooms.find(r=>r.id===selectedDevice.room)?.name} cfg={cfg} demo={admin&&demo}/>:<><h2>{chosen?.name||'设备控制'}</h2>{chosen?.id==='entry'?<><p>{entranceLabel(snap.controls?.door)}</p><button onClick={()=>go(controls)}>管理入户门</button></>:<p>点击设备图标查看状态和历史。</p>}{page===1&&deviceList()}</>}</aside></main></>}
 </>
}
function App(){
 const [session,set]=useState<Session>()
 const error=useHome(s=>s.error)
 function out(){
  useHome.setState(useHome.getInitialState())
  set({ok:false,demo:false,member:null})
 }
 const exit=()=>api('session','DELETE').then(out).catch(report)
 useEffect(()=>{
  window.addEventListener('signed-out',out)
  api<Session>('session').then(set).catch(e=>{out();report(e)})
  return()=>window.removeEventListener('signed-out',out)
 },[])
 if(!session)return <p role="status">正在连接家庭…</p>
 return <>{session.ok&&session.member?
 session.member.role==='guest'?<Guest member={session.member} exit={exit}/>:
 <Home member={session.member} demo={session.demo} exit={exit} onRevoked={out}/>:
 <Login signedIn={set}/>}
 {error&&<button className="error" role="alert" onClick={()=>useHome.setState({error:''})}>{error}　×</button>}</>
}
createRoot(document.getElementById('root')!).render(<App/>)
