import {useState,useEffect} from 'react'
import {api,date,id,label,report,summary,useHome,valueText,type Config,type Device,type Value,type Command} from './model'

import {thumbs} from './pics'
import './device.css'

type Log={time:number,value:Value}
const units:Record<string,string>={brightness:'%',colorTemp:' K',temperature:' °C',opening:'%',indoor:' °C',humidity:'%'}
const caption=(k:string)=>(label[k]||k).split(' ')[0]
const display=(cap:string,v:Value)=>v==null?'暂无':valueText(v)+(units[cap]||'')

function Trend({logs,cap}:{logs:Log[],cap:string}){
 if(!logs.every(l=>typeof l.value==='number'||typeof l.value==='boolean'))return null
 const points=logs.map(l=>Number(l.value))
 const min=cap==='power'?0:Math.min(...points),max=cap==='power'?1:Math.max(...points)
 const first=logs[0].time,last=logs[logs.length-1].time
 const tick=(v:number)=>cap==='power'?v?'开':'关':v
 const xy=logs.map((l,i)=>({
  x:first===last?169:46+246*(l.time-first)/(last-first),
  y:max===min?44:74-60*(points[i]-min)/(max-min)
 }))
 const path=xy.map(({x,y},i)=>i?'H'+x+'V'+y:'M'+x+' '+y).join(' ')
 return <svg className="trend" viewBox="0 0 304 105" role="img" aria-label={caption(cap)+'确认记录，按时间排列'}>
 {[14,44,74].map(y=><path key={y} d={'M46 '+y+'H292'} stroke="#dbe6f4" strokeDasharray="3 3"/>)}
 {max===min?<text x="3" y="48">{tick(max)}</text>:<><text x="3" y="18">{tick(max)}</text><text x="3" y="78">{tick(min)}</text></>}
 <path d={path} stroke="#3283f8" strokeWidth="2" fill="none"/>
 {xy.map(({x,y},i)=><circle key={i} cx={x} cy={y} r="3" fill="#3283f8" stroke="white">
 <title>{date(logs[i].time)} · {display(cap,logs[i].value)}</title></circle>)}
 <text x="46" y="99">{date(first)}</text>{first!==last&&<text x="292" y="99" textAnchor="end">{date(last)}</text>}
 </svg>
}

function History({d}:{d:Device}){
 const [cap,choose]=useState(Object.keys(d.state)[0])
 const [data,set]=useState<Log[]>(),[failed,fail]=useState(false)
 useEffect(()=>{
  let alive=true
  fail(false)
  api<Log[]>('devices/'+d.id+'/state-logs?capability='+cap)
   .then(r=>{if(alive)set(r)}).catch(()=>{if(alive)fail(true)})
  return()=>{alive=false}
 },[cap,d.id,d.version])
 return <section className="logbook">
 <div className="row"><h3>状态历史</h3><select aria-label="历史指标" value={cap} onChange={e=>{set(undefined);choose(e.target.value)}}>
 {Object.keys(d.state).map(k=><option key={k} value={k}>{label[k]||k}</option>)}</select></div>
 {failed?<p>历史加载失败，请重新选择指标。</p>:!data?<p>正在读取…</p>:!data.length?<p>暂无确认记录</p>:<>
 <Trend cap={cap} logs={data}/>
 <details><summary>最近 {data.length} 条确认记录</summary>
 {data.slice().reverse().map((l,i)=><div className="row" key={i}><small>{new Date(l.time*1000).toLocaleString()}</small><b>{display(cap,l.value)}</b></div>)}
 </details></>}
 </section>
}
export function useCommand(d:Device){
 const cmd=useHome(s=>s.snap.commands.find(c=>c.device===d.id))
 const [local,set]=useState<Command>()
 const [sending,lock]=useState(false)
 const current=cmd?.id===local?.id?cmd:local?.status==='pending'&&sending?local:cmd
 const busy=sending||current?.status==='pending'||!!d.sync
 async function send(capability:string,value:Value){
  if(busy)return
  lock(true)
  const requestId=id()
  const body={capability,value,requestId}
  const post=()=>api<Command>('devices/'+d.id+'/commands','POST',body)
  try{
   let res
   try{res=await post()}catch(e){if(!(e instanceof TypeError))throw e;res=await post()}
   set(res)
   for(let i=0;i<25;i++){
    await new Promise(resolve=>setTimeout(resolve,140))
    res=await api<Command>('commands/'+requestId)
    if(res.status!=='pending'){set(res);break}
   }
  }catch(e){report(e)}finally{lock(false)}
 }
 return {busy,current,send}
}
function Adjustment({cap,value,limits,disabled,apply}:{
 cap:string,value:number,limits:number[],disabled:boolean,apply:(v:number)=>void
}){
 const [draft,preview]=useState<number>()
 const [min,max]=limits
 const step=cap==='colorTemp'?100:cap==='temperature'?1:5
 function commit(v:number){
  preview(undefined)
  if(!disabled&&v!==value)apply(v)
 }
 return <div className={'adjustment '+cap}>
 <div className="row"><span>{caption(cap)}</span><span>{draft!==undefined?'预览 ':''}<strong>{draft??value}</strong>{units[cap]}</span></div>
 <div className="stepper">
 <button aria-label={'减少'+cap} disabled={disabled||value<=min} onClick={()=>apply(Math.max(min,value-step))}>−</button>
 <input aria-label={caption(cap)} type="range" min={min} max={max} step={1}
 disabled={disabled} value={draft??value} onChange={e=>preview(Number(e.target.value))}
 onPointerUp={e=>commit(Number(e.currentTarget.value))} onPointerCancel={()=>preview(undefined)}
 onKeyUp={e=>{if(draft!==undefined)commit(Number(e.currentTarget.value))}} onBlur={()=>preview(undefined)}/>
 <button aria-label={'增加'+cap} disabled={disabled||value>=max} onClick={()=>apply(Math.min(max,value+step))}>+</button>
 </div></div>
}
export function DeviceTakeover({d,rules}:{d:Device,rules:Config['capabilities'][string]}){
 const [now,tick]=useState(()=>Date.now()/1000)
 const [saving,setSaving]=useState(false)
 const pinned=!!d.hold_pinned
 const remaining=Math.max(0,Math.ceil(d.hold-Math.max(now,Date.now()/1000)))
 const active=pinned||remaining>0
 useEffect(()=>{
  if(pinned||d.hold<=Date.now()/1000)return
  const timer=window.setInterval(()=>{
   const time=Date.now()/1000
   tick(time)
   if(time>=d.hold)window.clearInterval(timer)
  },1000)
  return()=>window.clearInterval(timer)
 },[pinned,d.hold])
 async function change(mode:'takeover'|'release'){
  setSaving(true)
  try{await api('devices/'+d.id+'/'+mode,'POST')}catch(e){report(e)}
  finally{setSaving(false)}
 }
 if(!Object.values(rules).some(rule=>rule!==null))return null
 return <div className={'row takeoverControls'+(active?' takeover':'')}>
  <small aria-live={pinned?'polite':undefined}>{pinned?'持续手动接管':active?'手动接管 · '+remaining+' 秒':'未手动接管'}</small>
  {!pinned&&<button disabled={saving} onClick={()=>change('takeover')}>持续手动接管</button>}
  {active&&<button disabled={saving} onClick={()=>change('release')}>结束手动接管</button>}
 </div>
}

export function DeviceSettings({d,rules,disabled,send}:{
 d:Pick<Device,'state'|'type'>,rules:Config['capabilities'][string],disabled:boolean,send:(cap:string,value:Value)=>void
}){
 const entries=Object.entries(rules).filter(([cap])=>cap!=='power')
 if(!entries.length)return null
 return <section className="settings">
 {entries.map(([cap,rule])=>{
  const value=d.state[cap]
  if(rule===null)return <div className="row reading" key={cap}>{caption(cap)}<strong>{display(cap,value)}</strong></div>
  if(typeof rule==='boolean')return <button key={cap} role="switch" aria-checked={!!value} disabled={disabled} onClick={()=>send(cap,!value)}>{caption(cap)}</button>
  if(typeof rule[0]==='number')return <Adjustment key={cap} cap={cap} value={Number(value)} limits={rule as number[]} disabled={disabled} apply={v=>send(cap,v)}/>
  return <div className="options" key={cap}><span>{caption(cap)}</span>
  {rule.map(v=><button disabled={disabled} key={v} aria-pressed={v===value} onClick={()=>{if(v!==value)send(cap,v)}}>{v}</button>)}</div>
 })}
 {d.type==='curtain'&&<div className="options">{[0,50,100].map((v,i)=><button key={v} disabled={disabled} aria-pressed={d.state.opening===v} onClick={()=>{if(d.state.opening!==v)send('opening',v)}}>{['全关','半开','全开'][i]}</button>)}</div>}
 </section>
}

export function DevicePanel({d,cfg,demo,room}:{d:Device,cfg:Config,demo:boolean,room?:string}){
 const {busy,current,send}=useCommand(d)
 const simulate=(mode:string)=>api('devices/'+d.id+'/simulation?mode='+mode,'POST').catch(report)
 const rules=cfg.capabilities[d.type]
 const failed=current&&['failed','timeout','interrupted'].includes(current.status)
 const disabled=busy||!d.online
 const status=!d.online?'设备离线 · 保留上次确认值':d.sync?'超时 · 待同步':busy?'执行中':current?.reason
 return <>
 <div className="row deviceHead">
 {thumbs[d.type]&&<img src={thumbs[d.type]} alt=""/>}
 <div><h2 title={d.name}>{d.name}</h2><small title={d.id}>{room} · {date(d.updated)} 更新</small></div>
 {typeof rules.power==='boolean'?<button role="switch" aria-label={d.name+'开关'} aria-checked={!!d.state.power} disabled={disabled} onClick={()=>send('power',!d.state.power)}>{d.state.power?'开':'关'}</button>:<b className="badge">{summary(d)}</b>}
 </div>
 <DeviceSettings {...{d,rules,disabled,send}}/>
 {status&&<div role="status" className={'feedback '+(!d.online||d.sync||failed?'issue':'')}>{status}
 {current?.operator&&<small> · {current.operator}</small>}
 {!disabled&&current&&failed&&<button onClick={()=>send(current.capability,JSON.parse((current as Command&{value:string}).value))}>重试上次操作</button>}</div>}
 {demo&&<label className="simulation">模拟回报<select disabled={busy} value={d.fault} onChange={e=>simulate(e.target.value)}>{Object.entries({normal:'正常',offline:'离线',reject:'拒绝',timeout:'超时'}).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>}
 <DeviceTakeover d={d} rules={rules}/>
 <History d={d}/></>
}
