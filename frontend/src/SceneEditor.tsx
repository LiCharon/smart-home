import {useState} from 'react'
import {api,id,label,report,useHome,type Config,type Device,type SceneStep} from './model'

type Props={cfg:Config,sceneKey:string,close:()=>void,reload:()=>Promise<void>}
export function SceneEditor({cfg,sceneKey,close,reload}:Props){
 const devices=useHome(s=>s.snap.devices).filter(d=>d.furnitureId&&caps(d).length)
 function caps(d:Device){
  return Object.keys(cfg.capabilities[d.type]).filter(k=>cfg.capabilities[d.type][k]!==null)
 }
 function initial(d:Device,cap=caps(d)[0],delayMs=0):SceneStep{
  const rule=cfg.capabilities[d.type][cap]
  return {device:d.id,capability:cap,value:Array.isArray(rule)?rule[0]:true,delayMs}
 }
 const scene=cfg.scenes[sceneKey]
 const [name,rename]=useState(scene?.name||'')
 const [steps,set]=useState<SceneStep[]>(()=>scene?.steps||(devices.length?[initial(devices[0])]:[]))
 const [proceed,toggle]=useState(scene?.continueOnError??true)
 const [busy,lock]=useState(false)
 function change(i:number,patch:Partial<SceneStep>){
  set(steps.map((s,j)=>i===j?{...s,...patch}:s))
 }
 function reorder(i:number,to:number){
  const copy=steps.slice()
  const [item]=copy.splice(i,1)
  if(to>=0)copy.splice(to,0,item)
  set(copy.map((s,j)=>({...s,delayMs:steps[j].delayMs})))
 }
 async function save(remove=false){
  if(remove&&!confirm('删除这个自定义场景？已有执行记录会保留。'))return
  lock(true)
  try{
   await api('custom-scenes/'+(sceneKey||'custom-'+id()),remove?'DELETE':'PUT',remove?undefined:{name,steps,continueOnError:proceed})
   await reload()
   close()
  }catch(e){report(e)}finally{lock(false)}
 }
 return <form className="sequence" onSubmit={e=>{e.preventDefault();save()}}>
  <input aria-label="自定义场景名称" placeholder="场景名称，如洗浴模式" required maxLength={60} value={name} onChange={e=>rename(e.target.value)}/>
  <p>按顺序执行，等待时间从上一步结束计算。需要先开机时，请单独添加电源动作。</p>
  {!devices.length&&<p>请先在布局中添加可控制的设备。</p>}
  {steps.map((s,i)=>{
   const d=devices.find(v=>v.id===s.device)
   const rule=d&&cfg.capabilities[d.type][s.capability]
   return <div className="sequenceStep" key={i}>
    <b>{i+1}</b>
    <select aria-label="动作设备" value={s.device} required onChange={e=>change(i,initial(devices.find(v=>v.id===e.target.value)!,undefined,s.delayMs))}>
     {!d&&<option value={s.device}>设备已移除，请重选</option>}
     {devices.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
    </select>
    {d&&<select aria-label="执行动作" value={s.capability} onChange={e=>change(i,initial(d,e.target.value,s.delayMs))}>
     {caps(d).map(k=><option key={k} value={k}>{label[k]||k}</option>)}
    </select>}
    {Array.isArray(rule)&&typeof rule[0]==='number'?
     <input aria-label="动作数值" type="number" required min={rule[0]} max={rule[1]} value={Number(s.value)} onChange={e=>change(i,{value:Number(e.target.value)})}/>:
     d&&<select aria-label="动作值" value={String(s.value)} onChange={e=>change(i,{value:Array.isArray(rule)?e.target.value:e.target.value==='true'})}>
      {Array.isArray(rule)?rule.map(v=><option key={v}>{v}</option>):<><option value="true">开启</option><option value="false">关闭</option></>}
     </select>}
    {i>0&&<label>等待 <input aria-label="等待毫秒" type="number" min={0} max={10000} required value={s.delayMs} onChange={e=>change(i,{delayMs:Number(e.target.value)})}/> ms</label>}
    <div><button type="button" aria-label="上移" disabled={!i} onClick={()=>reorder(i,i-1)}>↑</button>
    <button type="button" aria-label="下移" disabled={i===steps.length-1} onClick={()=>reorder(i,i+1)}>↓</button>
    <button type="button" onClick={()=>reorder(i,-1)}>移除</button></div>
   </div>
  })}
  <div className="sequenceTools">
   <button type="button" disabled={!devices.length||steps.length>=32} onClick={()=>set([...steps,initial(devices[0])])}>＋ 添加动作</button>
   <label><input type="checkbox" checked={proceed} onChange={e=>toggle(e.target.checked)}/>失败时继续</label>
   {scene&&<button type="button" disabled={busy} onClick={()=>save(true)}>删除场景</button>}
   <button type="button" onClick={close}>取消</button>
   <button className="primary" disabled={busy||!name.trim()||!steps.length||steps.some(s=>!devices.some(d=>d.id===s.device))}>保存自定义场景</button>
  </div>
 </form>
}
