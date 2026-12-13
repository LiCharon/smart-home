import {lazy,Suspense,useState,useEffect,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {LogOut,Trash2} from 'lucide-react'
import {Studio} from './Studio'
import {thumbs} from './pics'
import mark from './qiju.svg'
import {Board} from './Plan'
import {DevicePanel} from './Devices'
import {Scenes} from './Scenes'
import {api,channel,date,download,empty,id,report,summary,useHome,type Config,type Plan,type Room} from './model'
import './style.css'
import {Dashboard} from './Dashboard'

const Viewer=lazy(()=>import('./Viewer'))
const pages=['平面图','三维空间','物品清单','场景与环境']
const home=pages.length
function Home({demo,exit}:{demo:boolean,exit:()=>void}){
 const [cfg,configure]=useState<Config>(),[rooms,setRooms]=useState<Room[]>([]),[room,setRoom]=useState('living-room')
 const [plan,set]=useState<Plan>(empty),[base,commit]=useState<Plan>(empty),[past,undo]=useState<Plan[]>([]),[future,redo]=useState<Plan[]>([])
 const [page,go]=useState(0),[selected,pick]=useState(''),[edit,editing]=useState(false)
 const [run,showRun]=useState('')
 function scenes(key=''){showRun(key);go(3)}
 const [q,query]=useState(''),[type,filter]=useState(''),[area,filterRoom]=useState(''),[saving,lock]=useState(false)
 const snap=useHome(s=>s.snap),online=useHome(s=>s.online)
 const dirty=base!==plan
 const chosen=plan.furniture.find(o=>o.id===selected)
 const selectedDevice=snap.devices.find(d=>d.id===(chosen?.deviceId||selected))
 function load(p:Plan){
  set(p);commit(p);undo([]);redo([]);go(p.version?home:0);editing(!p.version);pick(p.furniture.find(i=>i.deviceId)?.id||'')
  api<Room[]>('rooms').then(setRooms).catch(report)
 }
 useEffect(()=>{
  Promise.all([api<Config>('furniture-types'),api<Plan>('floor-plan')]).then(([c,p])=>{configure(c);load(p)}).catch(report)
  return channel()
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
 async function importFile(file:File){
  try{
   const value=JSON.parse(await file.text())
   if(!Array.isArray(value.furniture))throw Error('文件缺少物品数组')
   load(await api<Plan>('furniture/import','POST',{...value,baseVersion:base.version}))
  }catch(e){report(e)}
 }
 function cancel(){
  if(!dirty||confirm('放弃当前草稿并重新加载服务器布局？'))api<Plan>('floor-plan').then(load).catch(report)
 }
 function choose(k:string){pick(k);if(page===2)go(0)}
 function begin(){go(0);editing(true);pick('')}
 async function newRoom(){
  const name=prompt('新房间名称')
  if(name){const r=await api<Room>('rooms','POST',{id:id(),name});setRooms([...rooms,r]);setRoom(r.id)}
 }
 if(!cfg)return <p>正在加载家庭数据…</p>
 const types=cfg.furniture
 const common={plan,types,select:pick,selected}
 const roomOptions=rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)
 const list=plan.furniture.filter(o=>(!type||type===o.typeId)&&(!area||area===o.roomId)&&o.name.toLowerCase().includes(q.toLowerCase()))
 const close=()=>{if(!dirty||confirm('退出会丢弃未保存的修改，确定退出？'))exit()}
 function deviceList():ReactNode{
  return snap.devices.length?snap.devices.map(d=><div key={d.id} className="deviceRow"><button aria-pressed={selectedDevice?.id===d.id} onClick={()=>pick(d.furnitureId||d.id)}>
  {thumbs[d.type]&&<img src={thumbs[d.type]} alt=""/>}<span title={d.name}>{d.name}<small>{rooms.find(r=>r.id===d.room)?.name} · {d.furnitureId?date(d.updated):'未布放'}</small></span><b>{summary(d)}</b></button>
  {!d.furnitureId&&<button title="永久删除设备" onClick={()=>{if(confirm('确认删除未绑定设备？'))api('devices/'+d.id,'DELETE').catch(report)}}><Trash2/></button>}</div>):<p>保存智能家具后，设备会出现在这里。</p>
 }
 if(edit&&page===0)return <Studio {...{plan,types,selected,pick,room,setRoom,roomOptions,newRoom,change,dirty,save,saving,close}}
  cancel={cancel} inventory={()=>go(2)}
  undo={past.length?()=>{set(past.at(-1)!);undo(past.slice(0,-1));redo([...future,plan]);pick('')}:undefined}
  redo={future.length?()=>{set(future.at(-1)!);redo(future.slice(0,-1));undo([...past,plan]);pick('')}:undefined}
  demo={!plan.version&&!dirty&&demo?()=>api<Plan>('demo','POST').then(load).catch(report):undefined}/>
 return <><header><div className="brand"><img width="36" src={mark} alt=""/>栖居</div>
 <nav>{!edit&&<button aria-pressed={page===home} onClick={()=>go(home)}>家庭首页</button>}{pages.map((name,i)=><button key={name} aria-pressed={page===i} onClick={()=>{if(edit&&i===1)go(0);else if(i===3)scenes();else go(i)}}>{name}</button>)}</nav>
 <div className="row"><small>{online?'● 已连接':'正在重连'}</small><button title="退出登录" onClick={close}><LogOut/></button></div></header>
 {page===home?<Dashboard {...{plan,cfg,rooms,begin,scenes}} selected={selectedDevice} pick={pick} expand={()=>go(1)} details={()=>go(0)}/>:
 page===3?<Scenes cfg={cfg} initialRun={run}/>:page===2?<div className="inventory"><div className="row"><h2>物品清单 · {list.length}</h2><button onClick={begin}>添加物品</button>
 <button onClick={()=>download(plan)}>导出 JSON</button><label className="button">导入 JSON<input type="file" hidden disabled={dirty} accept=".json" onChange={e=>{const f=e.target.files?.[0];if(f)importFile(f);e.target.value=''}}/></label></div>
 <div className="filters"><input placeholder="搜索物品名称" value={q} onChange={e=>query(e.target.value)}/><select value={area} onChange={e=>filterRoom(e.target.value)}><option value="">全部房间</option>{roomOptions}</select><select value={type} onChange={e=>filter(e.target.value)}><option value="">全部类别</option>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
 {dirty&&<p>正在查看草稿，保存后可导入。导入采用追加方式，编号冲突时整批取消。</p>}
 <table><thead><tr>{['名称','类别','房间','坐标 (m)','角度','状态','操作'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>
 {list.map(o=>{const d=snap.devices.find(v=>v.id===o.deviceId);return <tr key={o.id}><td>{o.name}</td><td>{types.find(t=>t.id===o.typeId)?.name}</td><td>{rooms.find(r=>r.id===o.roomId)?.name}</td><td>{o.x}, {o.y}</td><td>{o.rotation}°</td><td>{d?summary(d)+' · '+date(d.updated):'—'}</td><td><button onClick={()=>{begin();choose(o.id)}}>定位编辑</button></td></tr>})}</tbody></table></div>:
 <><div className="tools"><b>我的家</b><small>{dirty?'未保存':'版本 '+plan.version}</small>

 <div className="space"/><button className="primary" onClick={begin}>编辑布局</button></div>
 <main className={'controlDesk '+(page===1?'viewer':'')}>{page===0&&<aside><h2>设备列表 <small>{snap.devices.length}</small></h2>{deviceList()}</aside>}
 {page===0?<Board {...common} change={change} edit={false} draw={false} add={()=>{}} stop={()=>{}}/>:<Suspense fallback={<p>正在载入三维空间…</p>}><Viewer {...common}/></Suspense>}
 <aside key={selectedDevice?.id}>{selectedDevice?<DevicePanel d={selectedDevice} room={rooms.find(r=>r.id===selectedDevice.room)?.name} cfg={cfg} demo={demo}/>:<><h2>{chosen?.name||'设备控制'}</h2><p>点击设备图标查看状态和历史。</p>{page===1&&deviceList()}</>}</aside></main></>}
 </>
}
function App(){
 const [session,set]=useState<{ok:boolean,demo:boolean}>(),[password,enter]=useState('')
 const error=useHome(s=>s.error)
 useEffect(()=>{
  const out=()=>set({ok:false,demo:false})
  window.addEventListener('signed-out',out)
  api<{ok:boolean,demo:boolean}>('session').then(set).catch(report)
  return()=>window.removeEventListener('signed-out',out)
 },[])
 return <>{session?.ok?<Home demo={session.demo} exit={()=>api('session','DELETE').then(()=>location.reload()).catch(report)}/>:<div className="login">
 <form onSubmit={async e=>{e.preventDefault();try{await api('session','POST',{password});enter('');useHome.setState({error:''});set(await api('session'))}catch(e){report(e)}}}>
 <div className="brand"><img width="36" src={mark} alt=""/>栖居</div><h1>欢迎回家</h1><p>登录后查看户型与设备状态</p><input type="password" autoComplete="current-password" placeholder="家庭口令" value={password} onChange={e=>enter(e.target.value)} required/><button className="primary">进入我的家</button></form></div>}
 {error&&<button className="error" role="alert" onClick={()=>useHome.setState({error:''})}>{error}　×</button>}</>
}
createRoot(document.getElementById('root')!).render(<App/>)
