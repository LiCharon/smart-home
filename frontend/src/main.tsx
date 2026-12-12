import {lazy,Suspense,useState,useEffect,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {House,Undo2,Redo2,Save,MousePointer2,PencilRuler,LogOut,Armchair,Lightbulb,AirVent,BedDouble,Sofa,Table2,Blinds,Thermometer,Tv,Flower2,Trash2,RotateCw} from 'lucide-react'
import {Board} from './Plan'
import {DevicePanel,Scenes} from './Devices'
import {api,channel,createItem,date,download,empty,id,report,summary,useHome,type Item,type Config,type Plan,type Point,type Room} from './model'
import './style.css'

const Viewer=lazy(()=>import('./Viewer'))
const icons:Record<string,typeof House>={lamp:Lightbulb,ac:AirVent,plant:Flower2,bed:BedDouble,sofa:Sofa,table:Table2,tv:Tv,sensor:Thermometer,curtain:Blinds}
const pages=['平面图','三维空间','物品清单','场景与环境']
function Home({demo,exit}:{demo:boolean,exit:()=>void}){
 const [cfg,configure]=useState<Config>(),[rooms,setRooms]=useState<Room[]>([]),[room,setRoom]=useState('living-room')
 const [plan,set]=useState<Plan>(empty),[base,commit]=useState<Plan>(empty),[past,undo]=useState<Plan[]>([]),[future,redo]=useState<Plan[]>([])
 const [page,go]=useState(0),[tool,mode]=useState(''),[selected,pick]=useState(''),[edit,editing]=useState(false)
 const [q,query]=useState(''),[type,filter]=useState(''),[area,filterRoom]=useState(''),[saving,lock]=useState(false)
 const snap=useHome(s=>s.snap),online=useHome(s=>s.online)
 const dirty=base!==plan
 const chosen=plan.furniture.find(o=>o.id===selected)
 const wall=selected.startsWith('wall:')?Number(selected.slice(5)):-1
 const selectedDevice=snap.devices.find(d=>d.id===(chosen?.deviceId||selected))
 function load(p:Plan){
  set(p);commit(p);undo([]);redo([]);editing(!p.version);mode('');pick(p.furniture.find(i=>i.deviceId)?.id||'')
  api<Room[]>('rooms').then(setRooms).catch(report)
 }
 useEffect(()=>{
  Promise.all([api<Config>('furniture-types'),api<Plan>('floor-plan')]).then(([c,p])=>{configure(c);load(p)}).catch(report)
  return channel()
 },[])
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape')mode('')}
  const warn=(e:BeforeUnloadEvent)=>{if(dirty)e.preventDefault()}
  window.addEventListener('keydown',key);window.addEventListener('beforeunload',warn)
  return()=>{window.removeEventListener('keydown',key);window.removeEventListener('beforeunload',warn)}
 },[dirty])
 function change(next:Plan){if(saving)return;undo([...past.slice(-49),plan]);set(next);redo([])}
 function patch(v:Partial<Item>){change({...plan,furniture:plan.furniture.map(o=>o.id===selected?{...o,...v}:o)})}
 function add(kind:string,p:Point){
  const t=cfg?.furniture.find(t=>t.id===kind)
  if(!t||!edit)return
  const o=createItem(t,room,p);change({...plan,furniture:[...plan.furniture,o]});pick(o.id);mode('')
 }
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
 function remove(){
  change({...plan,furniture:plan.furniture.filter(o=>o.id!==selected),walls:plan.walls.filter((_,i)=>i!==wall)})
  pick('')
 }
 function cancel(){
  if(!dirty||confirm('放弃当前草稿并重新加载服务器布局？'))api<Plan>('floor-plan').then(load).catch(report)
 }
 function choose(k:string){pick(k);if(page===2)go(0)}
 function begin(){go(0);editing(true);mode('')}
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
  <span>{d.name}<small>{rooms.find(r=>r.id===d.room)?.name} · {d.furnitureId?date(d.updated):'未布放'}</small></span><b>{summary(d)}</b></button>
  {!d.furnitureId&&<button title="永久删除设备" onClick={()=>{if(confirm('确认删除未绑定设备？'))api('devices/'+d.id,'DELETE').catch(report)}}><Trash2/></button>}</div>):<p>保存智能家具后，设备会出现在这里。</p>
 }
 return <><header><div className="brand"><House/>栖居</div>
 <nav>{pages.map((name,i)=><button key={name} aria-pressed={page===i} onClick={()=>{go(i);mode('')}}>{name}</button>)}</nav>
 <div className="row"><small>{online?'● 已连接':'正在重连'}</small><button title="退出登录" onClick={close}><LogOut/></button></div></header>
 {page===3?<Scenes cfg={cfg}/>:page===2?<div className="inventory"><div className="row"><h2>物品清单 · {list.length}</h2><button onClick={begin}>添加物品</button>
 <button onClick={()=>download(plan)}>导出 JSON</button><label className="button">导入 JSON<input type="file" hidden disabled={dirty} accept=".json" onChange={e=>{const f=e.target.files?.[0];if(f)importFile(f);e.target.value=''}}/></label></div>
 <div className="filters"><input placeholder="搜索物品名称" value={q} onChange={e=>query(e.target.value)}/><select value={area} onChange={e=>filterRoom(e.target.value)}><option value="">全部房间</option>{roomOptions}</select><select value={type} onChange={e=>filter(e.target.value)}><option value="">全部类别</option>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
 {dirty&&<p>正在查看草稿，保存后可导入。导入采用追加方式，编号冲突时整批取消。</p>}
 <table><thead><tr>{['名称','类别','房间','坐标 (m)','角度','状态','操作'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>
 {list.map(o=>{const d=snap.devices.find(v=>v.id===o.deviceId);return <tr key={o.id}><td>{o.name}</td><td>{types.find(t=>t.id===o.typeId)?.name}</td><td>{rooms.find(r=>r.id===o.roomId)?.name}</td><td>{o.x}, {o.y}</td><td>{o.rotation}°</td><td>{d?summary(d)+' · '+date(d.updated):'—'}</td><td><button onClick={()=>{choose(o.id);begin()}}>定位编辑</button></td></tr>})}</tbody></table></div>:
 <><div className="tools"><b>我的家</b><small>{dirty?'未保存':'版本 '+plan.version}</small>
 {edit&&page===0&&<><button aria-pressed={!tool} onClick={()=>mode('')}><MousePointer2/>选择</button><button aria-pressed={!!tool} onClick={()=>mode(tool?'':'wall')}><PencilRuler/>画墙</button>
 <button title="撤销" disabled={!past.length} onClick={()=>{set(past.at(-1)!);undo(past.slice(0,-1));redo([...future,plan]);pick('')}}><Undo2/></button>
 <button title="重做" disabled={!future.length} onClick={()=>{set(future.at(-1)!);redo(future.slice(0,-1));undo([...past,plan]);pick('')}}><Redo2/></button></>}
 <div className="space"/>{!plan.version&&!dirty&&demo&&<button onClick={()=>api<Plan>('demo','POST').then(load).catch(report)}>载入演示家庭</button>}
 {edit?<><button onClick={()=>download(plan)}>导出物品</button><button onClick={cancel}>重新加载</button><button className="primary" disabled={saving} onClick={save}><Save/>保存布局</button></>:<button className="primary" onClick={begin}>编辑布局</button>}</div>
 <main className={page===1?'viewer':''}>{page===0&&<aside>{edit?<><div className="row"><h2>家具库</h2><button onClick={()=>newRoom().catch(report)}>＋ 房间</button></div><select value={room} onChange={e=>setRoom(e.target.value)}>{roomOptions}</select>
 <div className="palette">{types.map((t,i)=>{const Icon=icons[t.icon]||Armchair;return <button title={'拖放或点击添加'+t.name} key={t.id} draggable onDragStart={e=>e.dataTransfer.setData('text/plain',t.id)} onClick={()=>add(t.id,[1.5+(i%4)*2,1.4+Math.floor(i/4)*2])}><Icon color={t.color}/>{t.name}<small>{t.width} × {t.height} m</small></button>})}</div></>:<><h2>设备列表</h2>{deviceList()}</>}</aside>}
 {page===0?<Board key={tool} {...common} change={change} edit={edit} draw={!!tool} add={add} stop={()=>mode('')}/>:<Suspense fallback={<p>正在载入三维空间…</p>}><Viewer {...common}/></Suspense>}
 <aside>{edit?<><h2>物品属性</h2>{chosen?<>
 <label>名称<input value={chosen.name} onChange={e=>patch({name:e.target.value})}/></label>
 <label>类别<select value={chosen.typeId} onChange={e=>{
  const next=types.find(t=>t.id===e.target.value)
  const prev=types.find(t=>t.id===chosen.typeId)
  if(!next)return
  const same=prev?.deviceType===next.deviceType
  if(!same&&chosen.deviceId&&!confirm('更换类别后原设备将保留在未布放列表，确定继续？'))return
  patch({
   typeId:next.id,name:chosen.name===prev?.name?next.name:chosen.name,
   width:next.width,height:next.height,
   deviceId:same?chosen.deviceId:null,unbound:same?chosen.unbound:false
  })
 }}>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
 <label>房间<select value={chosen.roomId} onChange={e=>patch({roomId:e.target.value})}>{roomOptions}</select></label>
 {(['x','y','width','height','rotation'] as const).map((k,i)=><label key={k}>{['横坐标 m','纵坐标 m','宽度 m','进深 m','角度 °'][i]}<input type="number" step={k==='rotation'?15:.1} value={chosen[k]} onChange={e=>patch({[k]:Number(e.target.value)})}/></label>)}
 {types.find(t=>t.id===chosen.typeId)?.deviceType&&<label>设备绑定<select value={chosen.deviceId||(chosen.unbound?'none':'')} onChange={e=>patch({deviceId:e.target.value==='none'?null:e.target.value||null,unbound:e.target.value==='none'})}><option value="">保存时新建</option><option value="none">不绑定</option>{snap.devices.filter(d=>d.id===chosen.deviceId||!d.furnitureId&&d.type===types.find(t=>t.id===chosen.typeId)?.deviceType).map(d=><option key={d.id} value={d.id}>{d.name} · {d.id.slice(0,10)}</option>)}</select></label>}
 <button onClick={()=>patch({rotation:(chosen.rotation+90)%360})}><RotateCw/>旋转 90°</button></>:wall>=0?<p>墙体 {wall+1} · 拖动墙线调整位置</p>:<p>点击画墙并依次选择端点。拖入家具后，选中物品可修改尺寸和角度。</p>}
 {(wall>=0||chosen)&&<button className="danger" onClick={remove}><Trash2/>删除图元</button>}<p>保存后进入设备控制。新增智能家具会自动绑定模拟设备。</p></>:selectedDevice?<DevicePanel key={selectedDevice.id} d={selectedDevice} cfg={cfg} demo={demo}/>:<><h2>{chosen?.name||'设备控制'}</h2><p>点击设备图标查看状态和历史。</p>{page===1&&deviceList()}</>}</aside></main></>}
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
 <div className="brand"><House/>栖居</div><h1>欢迎回家</h1><p>登录后查看户型与设备状态</p><input type="password" autoComplete="current-password" placeholder="家庭口令" value={password} onChange={e=>enter(e.target.value)} required/><button className="primary">进入我的家</button></form></div>}
 {error&&<button className="error" role="alert" onClick={()=>useHome.setState({error:''})}>{error}　×</button>}</>
}
createRoot(document.getElementById('root')!).render(<App/>)
