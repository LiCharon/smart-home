import {useEffect,useState,type FormEvent} from 'react'
import {api,ApiError,entranceLabel,useHome,type HouseControls} from './model'
import './admin.css'

type Control = keyof HouseControls

function ControlCard({control,title,state,allow}:{control:Control,title:string,state:boolean,allow:boolean}){
 const [password,setPassword]=useState('')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const door=control==='door'
 const status=door?entranceLabel(state):(state?'正在供电':'已断电')
 const action=door?(state?'关门并上锁':'解锁并开门'):(state?'切断电力':'恢复供电')
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(busy)return
  if(!door&&state&&!confirm('确认切断全屋电力？设备控制和场景将暂停。'))return
  setBusy(true)
  setError('')
  try{
   const result=await api<HouseControls>('house-controls/'+control,'PUT',{enabled:!state,password})
   useHome.setState(({snap})=>({snap:{...snap,controls:{...result,...snap.controls,[control]:result[control]}}}))
  }catch(error){setError(error instanceof Error?error.message:'操作失败')}
  finally{setPassword('');setBusy(false)}
 }
 return <section>
  <h2>{title}</h2>
  <p aria-live="polite">{status}</p>
  {!door&&<p>断电期间暂停设备控制和场景执行。恢复供电后，设备恢复断电前的设置。</p>}
  {allow&&<form onSubmit={submit}>
   <label>{title}密码<input type="password" inputMode="numeric" pattern="[0-9]{8}" maxLength={8}
    autoComplete="off" required value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></label>
   <button className="primary" disabled={busy}>{action}</button>
  </form>}
  {error&&<p role="alert">{error}</p>}
 </section>
}

export function HouseholdControls({admin}:{admin:boolean}){
 const controls=useHome(s=>s.snap.controls)
 const ready=!!controls
 const [failure,setFailure]=useState('')
 const [attempt,retry]=useState(0)
 useEffect(()=>{
  if(ready)return
  let active=true
  const controller=new AbortController()
  const timeout=window.setTimeout(()=>controller.abort(),5000)
  api<HouseControls>('house-controls','GET',undefined,controller.signal).then(state=>{
   if(!active)return
   if(typeof state?.door!=='boolean'||typeof state?.breaker!=='boolean')throw Error('状态数据不完整')
   useHome.setState(({snap})=>snap.controls?{}:{snap:{...snap,controls:state}})
  }).catch(error=>{
   if(!active)return
   setFailure(error instanceof ApiError&&error.status===404?
    '当前服务仍在使用旧版本，请重启智能家居系统服务后重试。':'无法读取门锁和总闸状态，请重试。')
  }).finally(()=>window.clearTimeout(timeout))
  return()=>{active=false;controller.abort();window.clearTimeout(timeout)}
 },[ready,attempt])
 return <main className="adminPage">
  <h1>门锁与总闸</h1>
  {controls?<>
   <ControlCard control="door" title="入户门" state={controls.door} allow/>
   <ControlCard control="breaker" title="电力总闸" state={controls.breaker} allow={admin}/>
  </>:failure?<section>
   <p role="alert">{failure}</p>
   <button onClick={()=>{setFailure('');retry(n=>n+1)}}>重试</button>
  </section>:<p role="status">正在读取门锁和总闸状态…</p>}
 </main>
}
