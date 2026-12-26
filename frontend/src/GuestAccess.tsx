import {useEffect,useRef,useState} from 'react'
import {api,report,type Member} from './model'

type Level='view'|'control'
type Levels=Record<string,Level>
type Option={id:string,name:string,room:string,roomName:string,type:string,controllable:boolean}
type Access={status:'none'|'expired'|'active',expires:number|null,devices:Levels,options:Option[],recommended:Levels}

export function GuestAccess({account,refresh}:{account:Member,refresh:()=>Promise<void>}){
 const [data,set]=useState<Access>()
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{if(data)dialog.current?.showModal()},[data])
 const [levels,select]=useState<Levels>({})
 const [duration,period]=useState('24')
 const [date,until]=useState('')
 const [busy,lock]=useState(false)
 const [notice,note]=useState('')
 const path='members/'+account.id+'/access'
 async function open(){
  lock(true)
  try{
   const a=await api<Access>(path)
   set(a);select(a.devices)
   period(a.status==='active'?a.expires?'keep':'forever':'24')
   note('')
  }catch(e){report(e)}finally{lock(false)}
 }
 const rooms=Array.from(new Map(data?.options.map(d=>[d.room,d.roomName])))
 function template(room:string){
  if(!data)return
  const next={...data.recommended}
  if(room)for(const d of data.options){
   if(d.room===room&&['lamp','ac','curtain','smart-tv','sensor'].includes(d.type))next[d.id]=d.controllable?'control':'view'
  }
  select(next);period(room?'72':'24')
 }
 function change(items:Option[],level:string){
  const next={...levels}
  for(const d of items){
   if(!level)delete next[d.id]
   else next[d.id]=level==='control'&&d.controllable?'control':'view'
  }
  select(next)
 }
 async function save(remove=false){
  if(remove&&!confirm('立即撤销 '+account.username+' 的全部设备权限？'))return
  const expires=duration==='forever'?null:duration==='keep'?data?.expires:
    duration==='date'?new Date(date).getTime()/1000:Date.now()/1000+Number(duration)*3600
  if(!remove&&expires!==null&&(!expires||expires<=Date.now()/1000)){report(new Error('请选择未来的截止时间'));return}
  lock(true)
  try{
   await api(path,remove?'DELETE':'PUT',remove?undefined:{expires,devices:levels})
   await refresh();set(undefined);note(remove?'已撤销授权':'授权已保存')
  }catch(e){report(e)}finally{lock(false)}
 }
 return <>
 <button disabled={busy||!account.active} onClick={open}>设备授权</button> <small>{notice}</small>
 {data&&<dialog ref={dialog} aria-label="访客设备授权" className="grantPanel" onCancel={()=>set(undefined)}>
  <div className="row"><h2>{account.username} · 设备授权</h2><button onClick={()=>set(undefined)}>关闭</button></div>
  <p>{data.status==='none'?'暂无授权':data.status==='expired'?'授权已到期':data.expires?'当前有效至 '+new Date(data.expires*1000).toLocaleString():'当前长期有效'} · 仅共享已选设备，新增设备不会自动共享。</p>
  <div className="grantToolbar">
   <button onClick={()=>template('')}>普通访客 · 24 小时</button>
   <select aria-label="留宿访客房间" value="" onChange={e=>template(e.target.value)}>
    <option value="" disabled>留宿访客 · 选择房间（3 天）</option>
    {rooms.map(([k,n])=><option key={k} value={k}>{n}</option>)}
   </select>
   <button onClick={()=>{select({});period('24')}}>自定义 · 清空选择</button>
  </div>
  <p>普通访客共享客厅基础设备、卫生间灯和排气扇。留宿模板额外共享指定房间的灯、空调、窗帘、电视和传感器。</p>
  {!rooms.length&&<p>请先保存已布放设备的户型。</p>}
  {rooms.map(([id,name])=>{
   const items=data.options.filter(d=>d.room===id)
   return <fieldset key={id}><legend>{name}</legend>
    <div className="grantToolbar">{[['','全部隐藏'],['view','全部只读'],['control','开放可控设备']].map(([v,n])=>
     <button key={v} onClick={()=>change(items,v)}>{n}</button>)}</div>
    {items.map(d=><label key={d.id}>{d.name}{!d.controllable&&'（只读设备）'}
     <select aria-label={d.name+'权限'} value={levels[d.id]||''} onChange={e=>change([d],e.target.value)}>
      <option value="">不可见</option><option value="view">仅查看</option>{d.controllable&&<option value="control">允许控制</option>}
     </select>
    </label>)}
   </fieldset>
  })}
  <div className="grantToolbar grantFooter">
   <select aria-label="授权有效期" value={duration} onChange={e=>period(e.target.value)}>
    {data.status==='active'&&data.expires&&<option value="keep">保留截止时间</option>}
    {[1,8,24,72].map(h=><option key={h} value={h}>{h} 小时</option>)}
    <option value="date">自定义截止时间</option><option value="forever">长期有效</option>
   </select>
   {duration==='date'&&<input aria-label="截止时间" type="datetime-local" value={date} onChange={e=>until(e.target.value)}/>}
   <button disabled={busy||data.status==='none'} onClick={()=>save(true)}>撤销授权</button>
   <button className="primary" disabled={busy||!Object.keys(levels).length} onClick={()=>save()}>保存授权</button>
  </div>
 </dialog>}
 </>
}
