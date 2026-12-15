import {useState} from 'react'
import {Box,Download,MapPin,Plus,Search,Upload} from 'lucide-react'
import {api,date,download,summary,useHome,type Plan,type Room,type Template} from './model'
import {thumbs} from './pics'
import './inventory.css'

export const blankFilters={q:'',room:'',type:'',group:''}
type Filters=typeof blankFilters
type Props={
 plan:Plan,rooms:Room[],types:Template[],dirty:boolean,begin:()=>void,admin:boolean,
 filters:Filters,setFilters:(f:Filters)=>void,locate:(id:string)=>void,
 control:(id:string)=>void,imported:(plan:Plan)=>void
}

export function Inventory({plan,rooms,types,dirty,begin,filters,setFilters,locate,control,imported,admin}:Props){
 const devices=useHome(s=>s.snap.devices)
 const [file,stage]=useState<{name:string,furniture:unknown[]}>()
 const [message,notice]=useState(''),[problem,warn]=useState(''),[busy,lock]=useState(false)
 const {q,room,type,group}=filters
 const names=new Map(rooms.map(r=>[r.id,r.name]))
 const templates=new Map(types.map(t=>[t.id,t]))
 const items=plan.furniture
 const smart=items.filter(o=>templates.get(o.typeId)?.deviceType).length
 const matches=items.filter(o=>
  (!group||(group==='smart')===!!templates.get(o.typeId)?.deviceType)&&
  (!type||o.typeId===type)&&(!room||o.roomId===room)&&o.name.toLowerCase().includes(q.trim().toLowerCase()))
 const filter=(next:Partial<Filters>)=>setFilters({...filters,...next})
 async function preview(f:File){
  notice('');warn('');stage(undefined)
  try{
   const data=JSON.parse(await f.text())
   if(data?.formatVersion!==1||!Array.isArray(data.furniture))throw Error('格式不符，请选择从物品清单导出的 JSON 文件。')
   if(!data.furniture.length)throw Error('文件中的物品清单为空。')
   stage({name:f.name,furniture:data.furniture})
  }catch(e){warn(e instanceof SyntaxError?'JSON 格式错误，请检查文件内容。':String(e instanceof Error?e.message:e))}
 }
 async function append(){
  if(!file||busy||dirty)return
  lock(true);warn('')
  try{
   const next=await api<Plan>('furniture/import','POST',{formatVersion:1,furniture:file.furniture,baseVersion:plan.version})
   imported(next);notice('已导入 '+file.furniture.length+' 件物品，布局已保存。');stage(undefined)
  }catch(e){warn(e instanceof TypeError?'连接中断，请刷新确认清单后再试。':e instanceof Error?e.message:String(e));stage(undefined)}
  finally{lock(false)}
 }
 return <div className="inventory">
 <div className="stockHead"><div><h1>物品清单</h1><small>{items.length} 件物品　·　{dirty?'未保存的草稿':'布局版本 '+plan.version}</small></div>
 {admin&&<><button onClick={()=>download(plan)} title="导出当前布局中的全部物品，筛选不影响导出范围"><Download/>导出 JSON</button>
 <label className="upload"><Upload/>导入 JSON<input type="file" aria-label="导入 JSON" disabled={dirty||busy} accept=".json" onChange={e=>{const f=e.target.files?.[0];if(f)preview(f);e.target.value=''}}/></label>
 <button className="primary" disabled={busy} onClick={begin}><Plus/>添加物品</button></>}</div>
 {dirty&&<p className="stockNote">正在查看工作台草稿。保存后可导入物品或打开设备控制。</p>}
 {file&&<div className="stockNote"><span>{file.name} · 将追加 {file.furniture.length} 件物品并保存。编号或绑定冲突时整批取消。</span>
 <button disabled={busy} onClick={()=>stage(undefined)}>取消</button><button className="primary" onClick={append} disabled={busy}>{busy?'正在导入':'确认追加'}</button></div>}
 {problem&&<div role="alert" className="stockNote problem">{problem}<button onClick={()=>warn('')}>关闭</button></div>}
 {message&&<div role="status" className="stockNote">{message}<button onClick={()=>notice('')}>关闭</button></div>}
 <div className="stockBox">
 <div className="stockFilters">
 <div className="stockGroups">{[['','全部',items.length],['smart','智能设备',smart],['plain','普通物品',items.length-smart]].map(([k,name,n])=>
 <button key={k} aria-pressed={k===group} onClick={()=>filter({group:String(k)})}>{name} <small>{n}</small></button>)}</div>
 <label><Search/><input type="search" aria-label="搜索物品名称" placeholder="搜索物品名称" value={q} onChange={e=>filter({q:e.target.value})}/></label>
 <select aria-label="按房间筛选" value={room} onChange={e=>filter({room:e.target.value})}><option value="">全部房间</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
 <select aria-label="按类别筛选" value={type} onChange={e=>filter({type:e.target.value})}><option value="">全部类别</option>{types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
 <button disabled={!q&&!room&&!type&&!group} onClick={()=>setFilters(blankFilters)}>重置</button>
 </div>
 <div className="stockScroll">
 <table><thead><tr>{['名称','类别','房间','尺寸 (m)','坐标 (m)','角度','设备状态',...(admin?['操作']:[])].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>
 {matches.map(o=>{
  const t=templates.get(o.typeId),d=devices.find(v=>v.id===o.deviceId)
  const image=t&&thumbs[t.icon]
  const state=d?summary(d):o.deviceId?'同步中':t?.deviceType?(o.unbound?'未绑定':'保存后绑定'):'—'
  return <tr key={o.id}><td><div className="stockName">{image?<img src={image} alt=""/>:<Box/>}<b title={o.name}>{o.name}</b></div></td>
  <td>{t?.name}</td><td>{names.get(o.roomId)}</td><td>{o.width} × {o.height}</td><td>{o.x}, {o.y}</td><td>{o.rotation}°</td>
  <td>{d?<button className={'stateLink '+(!d.online||d.sync?'warn':d.state.power===false?'off':'')} title={'控制与历史 · '+d.id} disabled={dirty||busy} onClick={()=>control(o.id)}>{state}<small>{date(d.updated)}</small></button>:state}</td>
 {admin&&<td><button className="locate" disabled={busy} onClick={()=>locate(o.id)}><MapPin/>定位编辑</button></td>}</tr>
 })}</tbody></table>
 {!matches.length&&<div className="stockEmpty"><Box/><h2>{items.length?'没有匹配的物品':'还没有布放物品'}</h2>
 {items.length?<button onClick={()=>setFilters(blankFilters)}>清除筛选</button>:admin&&<button onClick={begin}>去工作台布放</button>}</div>}
 </div>
 <div className="stockFoot"><span aria-live="polite">显示 {matches.length} / {items.length} 件</span>
 {admin&&matches.length>0&&matches.length<items.length&&<button onClick={()=>download({...plan,furniture:matches})}><Download/>导出筛选结果</button>}
 <span>点击设备状态查看控制与历史{admin&&'　·　顶部导出包含全部物品，不含墙体'}</span></div>
 </div></div>
}
