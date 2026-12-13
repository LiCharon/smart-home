import {useState,useEffect} from 'react'
import {api,date,id,label,report,summary,useHome,valueText,type Config,type Device,type Value,type Env,type Command} from './model'

type Log={capability:string,time:number,value:Value}
function History({d}:{d:Device}){
 const [data,set]=useState<Log[]>([]),[cap,choose]=useState(Object.keys(d.state)[0])
 useEffect(()=>{let alive=true;api<Log[]>('devices/'+d.id+'/state-logs?capability='+cap).then(r=>{if(alive)set(r)}).catch(report);return()=>{alive=false}},[cap,d.id,d.version])
 const nums=data.map(l=>Number(l.value)),min=Math.min(...nums),max=Math.max(...nums)
 return <><h3>状态历史</h3><select value={cap} onChange={e=>choose(e.target.value)}>{Object.keys(d.state).map(k=><option key={k} value={k}>{label[k]}</option>)}</select>
 {!data.length?<p>暂无确认记录</p>:<>
 {nums.every(Number.isFinite)&&<svg viewBox="0 0 260 80" className="chart"><path d="M8 8V72H252" fill="none" stroke="#ccc"/>
 <polyline points={nums.map((v,i)=>[10+240*i/Math.max(1,nums.length-1),66-(v-min)*56/(max-min||1)].join(',')).join(' ')} stroke="#10816b" fill="none" strokeWidth="2"/>
 {nums.map((v,i)=><circle key={i} cx={10+240*i/Math.max(1,nums.length-1)} cy={66-(v-min)*56/(max-min||1)} r={3} fill="#10816b"/>)}</svg>}
 <div className="history">{data.slice().reverse().map((l,i)=><p key={i}>{new Date(l.time*1000).toLocaleString()} · {valueText(l.value)}</p>)}</div></>}
 </>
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
export function DevicePanel({d,cfg,demo}:{d:Device,cfg:Config,demo:boolean}){
 const {busy,current,send}=useCommand(d)
 const simulate=(mode:string)=>api('devices/'+d.id+'/simulation?mode='+mode,'POST').catch(report)
 return <><div className="row"><h2>{d.name}</h2><b className="badge">{summary(d)}</b></div>
 <small>{d.id.slice(0,14)} · {date(d.updated)} 更新</small>
 {Object.entries(cfg.capabilities[d.type]).map(([cap,rule])=><div className="field" key={cap}><label>{label[cap]||cap}</label>
 {rule===null?<b>{valueText(d.state[cap])}</b>:typeof rule==='boolean'?<button role="switch" aria-label={d.name+'开关'} aria-checked={!!d.state[cap]} disabled={busy} onClick={()=>send(cap,!d.state[cap])}>{d.state[cap]?'开':'关'}</button>:
 typeof rule[0]==='number'?<div className="stepper"><button aria-label={'减少'+cap} disabled={busy||Number(d.state[cap])<=Number(rule[0])} onClick={()=>send(cap,Math.max(Number(rule[0]),Number(d.state[cap])-(cap==='colorTemp'?100:cap==='temperature'?1:5)))}>−</button>
 <b>{d.state[cap]}</b><button aria-label={'增加'+cap} disabled={busy||Number(d.state[cap])>=Number(rule[1])} onClick={()=>send(cap,Math.min(Number(rule[1]),Number(d.state[cap])+(cap==='colorTemp'?100:cap==='temperature'?1:5)))}>+</button></div>:
 <select disabled={busy} value={String(d.state[cap])} onChange={e=>send(cap,e.target.value)}>{rule.map(v=><option key={v}>{v}</option>)}</select>}</div>)}
 <p className="message">{busy?(d.sync?'超时 · 待同步':'已受理 · 执行中'):current?.reason||'等待首次操作'}</p>
 {!busy&&current&&['failed','timeout','interrupted'].includes(current.status)&&<button onClick={()=>send(current.capability,JSON.parse((current as Command&{value:string}).value))}>重试上次操作</button>}
 {demo&&<><label>模拟回报<select disabled={busy} value={d.fault} onChange={e=>simulate(e.target.value)}>{Object.entries({normal:'正常',offline:'离线',reject:'拒绝',timeout:'超时'}).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
 {d.hold>Date.now()/1000&&<button onClick={()=>simulate('release')}>结束手动接管</button>}</>}
 <History d={d}/></>
}
type Run={id:string,scene:string,status:string,explanation:string,actions:{action:string,status:string,reason:string}[]}
export const startScene=(key:string)=>api<{runId:string}>('scenes/'+key+'/runs','POST',{requestId:id()})
export function Scenes({cfg,initialRun=''}:{cfg:Config,initialRun?:string}){
 const {eventId,environment,rule}=useHome(s=>s.snap)
 const [runs,set]=useState<Run[]>([]),[rid,choose]=useState(initialRun),[run,detail]=useState<Run>()
 const [env,edit]=useState<Env>(()=>environment.time?environment:{indoor:32,outdoor:35,humidity:75,season:'夏季',lux:80,online:true})
 useEffect(()=>{let alive=true;api<Run[]>('scene-runs').then(async r=>{
  if(!alive)return
  set(r);const key=rid||r[0]?.id
  if(key){const data=await api<Run>('scene-runs/'+key);if(alive)detail(data)}
 }).catch(report);return()=>{alive=false}},[rid,eventId])
 function sample(){
  const {season,indoor,outdoor,lux,humidity,online}=env
  api('env/latest','POST',{season,indoor,outdoor,lux,humidity,online}).catch(report);choose('')
 }
 return <div className="scenePage"><section><h2>一键场景</h2><p>先提交环境读数，再选择场景。手动接管期间自动动作会跳过该设备。</p><div className="row">
 {Object.entries(cfg.scenes).map(([k,v])=><button key={k} className="primary" onClick={()=>startScene(k).then(r=>choose(r.runId)).catch(report)}>{v.name}</button>)}</div>
 <h3>执行记录</h3>{runs.length?<select value={rid||runs[0].id} onChange={e=>choose(e.target.value)}>{runs.map((r,i)=><option key={r.id} value={r.id}>{i+1} · {label[r.scene]} · {label[r.status]}</option>)}</select>:<p>暂无记录</p>}
 {run&&<><p className="message">{run.explanation}</p>{run.actions.map((a,i)=><div className="result" key={i}><b>{a.action}</b><span>{label[a.status]} · {a.reason}</span></div>)}</>}</section>
 <section><h2>模拟环境</h2><small>{environment.time?'最近采样 '+date(environment.time):'还没有采样'}</small>
 <label>季节<select value={env.season} onChange={e=>edit({...env,season:e.target.value})}>{['春季','夏季','秋季','冬季'].map(v=><option key={v}>{v}</option>)}</select></label>
 {(['indoor','outdoor','humidity','lux'] as const).map((k,i)=><label key={k}>{['室内 °C','室外 °C','湿度 %','光照 lx'][i]}<input type="number" value={env[k]} onChange={e=>edit({...env,[k]:Number(e.target.value)})}/></label>)}
 <label>读数有效<input type="checkbox" checked={env.online} onChange={e=>edit({...env,online:e.target.checked})}/></label><button className="primary" onClick={sample}>提交环境读数</button>
 <h3>环境自适应</h3><label>采样时自动调节灯光与空调<input type="checkbox" checked={!!rule.enabled} onChange={e=>{choose('');api('automation?enabled='+e.target.checked,'PUT').catch(report)}}/></label><p>{rule.reason}</p></section></div>
}
