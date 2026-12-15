import mark from './qiju.svg'
import {useSizing} from './Sizing'
import {useState,useEffect} from 'react'
import {lazy,Suspense,useMemo,type ReactNode} from 'react'
import {Box,Columns2,PanelLeftClose,X,ChevronRight,Search,Undo2,Redo2,RotateCw,Copy,Trash2,MousePointer2,PencilRuler,Armchair,Lightbulb,Layers,Save,Maximize2,Minimize2,PictureInPicture2,LayoutGrid,Blend,Ruler,Tags,LogOut,Download} from 'lucide-react'
import {Board} from './Plan'
import {thumbs,bathroomIcons} from './pics'
import {regions,resizeWall} from './geometry'
import {createItem,id,useHome,summary,report,download,type Item,type Plan,type Template,type Point} from './model'
import './studio.css'
const Viewer=lazy(()=>import('./Viewer'))
const rails=[[MousePointer2,'选择'],[PencilRuler,'画墙'],[Armchair,'家具'],[Lightbulb,'设备'],[Layers,'清单']] as const
const commonRooms=['阳台','餐厅','书房','玄关','主卧','次卧','厨房','卫生间','儿童房','衣帽间','储物间','洗衣房','客房','走廊','露台']
const modes=[[LayoutGrid,'平面图'],[Box,'三维'],[Columns2,'分屏']] as const

type Props={
 plan:Plan;types:Template[];selected:string;pick:(k:string)=>void;room:string;setRoom:(k:string)=>void
 roomOptions:ReactNode;newRoom:(name:string)=>Promise<void>;change:(p:Plan)=>void;dirty:boolean;save:()=>void
 saving:boolean;close:()=>void;cancel:()=>void;inventory:()=>void;manage:()=>void;undo?:()=>void;redo?:()=>void;demo?:()=>void
}
export function Studio({plan,types,selected,pick,room,setRoom,roomOptions,newRoom,change,dirty,save,saving,close,cancel,inventory,manage,undo,redo,demo}:Props){
 const [bathOnly,filterBath]=useState(false)
 const [addingRoom,showRooms]=useState(false)
 const [creatingRoom,creating]=useState(false)
 async function chooseRoom(name:string){
  if(!name||creatingRoom)return
  creating(true)
  try{await newRoom(name);showRooms(false)}catch(error){report(error)}
  finally{creating(false)}
 }
 const [highlight,highlightArea]=useState<number>()
 const [draft,live]=useState<Plan|null>(null)
 const faces=useMemo(()=>regions(plan.walls),[plan.walls])
 const snap=useHome(s=>s.snap)
 const [mode,view]=useState(0),[panel,open]=useState(2),[mini,peek]=useState(true),[decor,texture]=useState(true),[measures,measure]=useState(true),[labels,tag]=useState(false),[q,query]=useState(''),[focus,hide]=useState(false)
 const ds=snap.devices
 useEffect(()=>highlightArea(undefined),[plan.walls,mode,measures])
 const item=plan.furniture.find(o=>o.id===selected),wall=selected.startsWith('wall:')?Number(selected.split(':')[1]):-1
 const active=panel===1,show=panel>=2||!!item,small=mode===0&&mini&&!focus
 const {style,grip}=useSizing(show&&!focus)
 const current=ds.find(d=>d.id===item?.deviceId)
 function rail(i:number){if(i===1&&mode===1)view(0);pick('');open(i);query('')}
 function select(k:string){if(active&&k)open(0);pick(k)}
 function patch(a:Partial<Item>){if(item)change({...plan,furniture:plan.furniture.map(o=>o===item?{...o,...a}:o)})}
 function add(kind:string,p:Point=[3,4],from?:Item){
  const t=types.find(t=>t.id===kind);if(!t)return
  const o=from?{...from,id:id(),deviceId:null,x:Math.min(50,from.x+.5),y:Math.min(50,from.y+.5)}:createItem(t,room,p)
  change({...plan,furniture:[...plan.furniture,o]});select(o.id)
 }
 function remove(){if(!selected)return;change({...plan,furniture:plan.furniture.filter(o=>o.id!==selected),walls:plan.walls.filter((_,i)=>i!==wall)});pick('')}
 function length(value:number){
  const resized=resizeWall(plan.walls[wall],value)
  if(!resized){report(Error('长度必须大于零，且端点应在 0 至 50 米内'));return}
  change({...plan,walls:plan.walls.map((w,i)=>i===wall?resized:w)})
 }
 const tiles=[[Blend,'材质',decor,texture],[Ruler,'尺寸',measures,measure],[Tags,'状态',labels,tag]] as const
 useEffect(()=>{function keydown(e:KeyboardEvent){
 if(saving)return
 if(e.key==='Escape'){pick('');hide(false);if(active)open(0)}
 if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return
 if(e.key==='Delete')remove()
 if(e.ctrlKey&&e.key==='z'){e.preventDefault();(e.shiftKey?redo:undo)?.()}
 if(e.ctrlKey&&e.key==='s'){e.preventDefault();save()}
 }window.addEventListener('keydown',keydown);return()=>window.removeEventListener('keydown',keydown)})
 const tools=item&&<div className="tools"><button title="旋转 90°" onClick={()=>patch({rotation:(item.rotation+90)%360})}><RotateCw/></button><button title="复制" onClick={()=>add(item.typeId,undefined,item)}><Copy/></button><button title="删除" className="red" onClick={remove}><Trash2/></button></div>
 const common={types,selected,select}
 const image=(o:Item)=>thumbs[types.find(t=>t.id===o.typeId)?.icon||'']||mark
 const results=types.filter(t=>!!t.deviceType===(panel===3)&&(!bathOnly||bathroomIcons.has(t.icon))&&t.name.includes(q.trim()))
 const drawer=<aside><div className="heading"><h2>{selected?'编辑属性':panel===4?'物品清单':panel===3?'智能设备':'家具库'}</h2><button title={selected?'返回':'收起面板'} onClick={()=>selected?pick(''):rail(0)}>{selected?<X/>:<PanelLeftClose/>}</button></div>
 {item?<><div className="product"><img src={image(item)}/></div> <label>名称<input value={item.name} onChange={e=>patch({name:e.target.value})}/></label>
 <label>类别<select value={item.typeId} onChange={e=>{
  const next=types.find(t=>t.id===e.target.value)
  const prev=types.find(t=>t.id===item.typeId)
  if(!next)return
  const same=prev?.deviceType===next.deviceType
  if(!same&&item.deviceId&&!confirm('更换类别后原设备将保留在未布放列表，确定继续？'))return
  patch({
   typeId:next.id,name:item.name===prev?.name?next.name:item.name,
   width:next.width,height:next.height,
   deviceId:same?item.deviceId:null,unbound:same?item.unbound:false
  })
 }}>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
 <label>房间<select value={item.roomId} onChange={e=>patch({roomId:e.target.value})}>{roomOptions}</select></label>
 {(['x','y','width','height','rotation'] as const).map((k,i)=><label key={k}>{['横坐标 m','纵坐标 m','宽度 m','进深 m','角度 °'][i]}<input type="number" step={k==='rotation'?15:.1} value={item[k]} onChange={e=>patch({[k]:Number(e.target.value)})}/></label>)}
 {types.find(t=>t.id===item.typeId)?.deviceType&&<label>设备绑定<select value={item.deviceId||(item.unbound?'none':'')} onChange={e=>patch({deviceId:e.target.value==='none'?null:e.target.value||null,unbound:e.target.value==='none'})}><option value="">保存时新建</option><option value="none">不绑定</option>{snap.devices.filter(d=>d.id===item.deviceId||!d.furnitureId&&d.type===types.find(t=>t.id===item.typeId)?.deviceType).map(d=><option key={d.id} value={d.id}>{d.name} · {d.id.slice(0,10)}</option>)}</select></label>}
 <p>{current?'设备状态 · '+summary(current):types.find(t=>t.id===item.typeId)?.deviceType&&!item.unbound?'保存后创建独立设备':''}</p>{tools}
 </>:wall>=0?<><h3>墙体 {wall+1}</h3><form key={JSON.stringify(plan.walls[wall])} onSubmit={e=>{e.preventDefault();length(Number(new FormData(e.currentTarget).get('length')))}}><label>长度 m<input type="number" name="length" required min=".01" step=".01" defaultValue={Math.hypot(plan.walls[wall].start[0]-plan.walls[wall].end[0],plan.walls[wall].start[1]-plan.walls[wall].end[1]).toFixed(2)}/></label><button className="save">应用长度</button></form><p>固定起点，沿原方向调整终点。相邻墙体保持原位。</p><button className="red row" onClick={remove}><Trash2/>删除这段墙</button></>:panel===4?<><button onClick={inventory}>打开物品清单与导入导出</button>{plan.furniture.map(o=><button key={o.id} className="entry" onClick={()=>pick(o.id)}><img src={image(o)}/>{o.name}<ChevronRight/></button>)}</>:<>
 <div className="roomChoice"><select aria-label="布放房间" value={room} onChange={e=>setRoom(e.target.value)}>{roomOptions}</select><button aria-expanded={addingRoom} onClick={()=>showRooms(!addingRoom)}>＋ 房间</button></div>
 {addingRoom&&<fieldset className="roomPicker" disabled={creatingRoom}>
  <legend>添加或切换房间</legend>
  {commonRooms.map(name=><button key={name} onClick={()=>chooseRoom(name)}>{name}</button>)}
  <form onSubmit={e=>{e.preventDefault();chooseRoom(String(new FormData(e.currentTarget).get('name')).trim())}}>
   <input name="name" aria-label="新房间名称" placeholder="自定义房间名" required maxLength={30}/>
   <button>添加</button>
  </form>
 </fieldset>}
 <div className="search"><Search/><input value={q} placeholder={panel===3?'搜索设备':'搜索家具'} onChange={e=>query(e.target.value)}/></div>
 <div className="bathFilter">
  <button aria-pressed={!bathOnly} onClick={()=>filterBath(false)}>全部</button>
  <button aria-pressed={bathOnly} onClick={()=>filterBath(true)}>卫浴</button>
 </div>
 <div className="caption2">{panel===3?'模拟设备':'普通家具与门窗'} · {results.length}<small>点击或拖入</small></div>
 <div className="library">{results.map(t=><button key={t.id} title={'拖放或点击添加'+t.name} draggable onDragStart={e=>e.dataTransfer.setData('text/plain',t.id)} onClick={()=>add(t.id,[1.5+plan.furniture.length%4*2,1.4+Math.floor(plan.furniture.length/4)%4*1.8])}><img draggable={false} src={thumbs[t.icon]||mark}/><b>{t.name}</b><small>{t.width} × {t.height} m</small></button>)}</div>{!results.length&&<p>没有匹配的物品，请换个名称。</p>}</>}</aside>
 return <div style={style as React.CSSProperties} inert={saving} className={'studio mode'+mode+(focus?' focus':'')}>
 <header><div className="brand"><img src={mark} alt=""/>智能家居系统</div><span className="divider"/><b>我的家</b><small title="按墙体中心线计算">{faces.length===1?faces[0].area.toFixed(2)+' m²':faces.length?faces.length+' 个闭合区':'未闭合'}</small>
 <nav>{modes.map(([I,n],i)=><button key={n} aria-pressed={mode===i} onClick={()=>{view(i);if(active)open(0)}}><I/>{n}</button>)}</nav>

 <div className="right"><small>{dirty?'未保存':'版本 '+plan.version}</small>
 <button onClick={manage}>成员管理</button>
 {demo&&<button onClick={demo}>载入演示家庭</button>}
 <button title="导出物品" onClick={()=>download(plan)}><Download/></button>
 <button onClick={cancel}>{dirty?'重新加载':plan.version?'返回控制':'重新加载'}</button>
 <button className="save" onClick={save}><Save/>保存布局</button>
 <button title="退出登录" onClick={close}><LogOut/></button></div></header>
 <main>{!focus&&<><section className="rail">{rails.map(([I,n],i)=><button key={n} aria-pressed={panel===i&&!selected||!!selected&&i===0} onClick={()=>rail(i)}><I/>{n}</button>)}</section>{show&&<>{drawer}{grip('library')}</>}</>}
 <div className={'desk'+(small?' inset':'')}>
 {measures&&mode!==1&&faces.length>0&&<details className="areas"><summary>闭合区域 · {faces.length}</summary>
 {faces.map((face,i)=><button key={i} onMouseEnter={()=>highlightArea(i)} onMouseLeave={()=>highlightArea(undefined)} onFocus={()=>highlightArea(i)} onBlur={()=>highlightArea(undefined)}>区域 {i+1}　{face.area.toFixed(2)} m²</button>)}
 <small>按墙体中心线计算，房间归属手动设置</small></details>}
 <div className="bar"><button title="撤销" disabled={!undo} onClick={undo}><Undo2/></button><button title="重做" disabled={!redo} onClick={redo}><Redo2/></button>
 {mode!==1&&<><span className="divider"/>{tiles.map(([I,n,b,f])=><button key={n} aria-pressed={b} onClick={()=>f(!b)}><I/>{n}</button>)}</>}
 </div>
 <div className="rightbar">{mode===0&&!small&&!focus&&<button onClick={()=>peek(true)}><PictureInPicture2/>三维小窗</button>}<button title={focus?'退出专注':'专注模式'} onClick={()=>hide(!focus)}>{focus?<Minimize2/>:<Maximize2/>}</button></div>
 {mode!==1&&<div className="drawing"><Board {...common} plan={plan} change={change} edit add={add} draw={active} stop={()=>open(0)} {...{live,decor,measures,labels,tools,highlight}}/></div>}
 {mode===2&&grip('split')}
 {(mode!==0||small)&&<div className={'viewer'+(small?' mini':'')}>{small&&<div className="miniTitle"><Box/>三维预览<button title="放大预览" onClick={()=>view(1)}><Maximize2/></button><button title="关闭小窗" onClick={()=>peek(false)}><X/></button></div>}<Suspense fallback={<p>载入三维空间…</p>}><Viewer {...common} plan={draft||plan}/></Suspense>{small&&grip('preview')}</div>}
 {wall>=0&&!show&&!focus&&<button className="banner" onClick={()=>open(2)}>编辑属性 · 墙体<ChevronRight/></button>}
 {active&&<div className="banner">依次点击墙体端点　·　Esc 结束</div>}
 </div></main></div>
}
