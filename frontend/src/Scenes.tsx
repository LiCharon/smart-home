import {useEffect,useState} from 'react'
import {Check,ChevronRight,Clock,CloudSun,Droplets,History,Lightbulb,Play,Sun,Thermometer,Zap} from 'lucide-react'
import {api,date,id,label,report,sampleDate,sceneScope,useHome,type Config,type Env} from './model'
import './scenes.css'
import {SceneEditor} from './SceneEditor'

type RecordHead={id:string,scene:string,status:string,explanation:string,time:number}
type Action={device:string,action:string,status:string,reason:string}
type Run=RecordHead & {actions:Action[],operator?:string|null}
export const startScene=(key:string)=>api<{runId:string}>('scenes/'+key+'/runs','POST',{requestId:id()})

// Keep the stored description available for older records or custom capabilities.
function actionText(raw:string){
 const parts=/^(.*) · (\w+) = (.*)$/.exec(raw)
 if(!parts)return raw
 const [,name,cap,value]=parts
 switch(cap){
  case 'power':return name+' · '+(value==='True'?'打开':'关闭')
  case 'brightness':return name+' · 亮度 '+value+'%'
  case 'colorTemp':return name+' · 色温 '+value+' K'
  case 'opening':return name+' · 开度 '+value+'%'
  case 'temperature':return name+' · 设为 '+value+' °C'
  case 'fan':return name+' · 风速 '+value
  case 'mode':return name+' · '+value
  case 'skip':return name+' · 温控'
  default:return raw
 }
}

function Landscape({kind}:{kind:string}){
 return <svg aria-hidden="true" viewBox="0 0 130 110" className="landscape">
 {kind==='evening'?<>
 <path fill="#f4bd93" d="M0 67Q52 53 79 67T130 54V110H0Z"/>
 <circle cx="93" cy="44" r="20" fill="#fff0b6"/>
 <path fill="#b985ac" d="M0 76Q43 64 78 78T130 68V110H0Z"/>
 <path fill="#786387" d="M50 110V78L78 60 106 78V110Z"/>
 <path fill="#5b4b72" d="M43 80l35-24 35 24H43Z"/>
 <path fill="#ffe1a0" d="M60 85h13v13H60Zm23 0h13v13H83Z"/>
 <path fill="#654e76" d="M0 110Q51 96 87 105T130 100V110Z"/>
 </>:kind==='sleep'?<>
 <path fill="#fffde7" d="M72 18A21 21 0 1 0 99 44A24 24 0 0 1 72 18"/>
 <path fill="white" d="m47 32 2 5 5 2-5 2-2 5-2-5-5-2 5-2zM113 14l1 4 4 1-4 1-1 4-1-4-4-1 4-1z"/>
 <path fill="#b9b3f4" d="M0 110Q35 50 83 70T130 48V110Z"/>
 <path fill="#9289dd" d="M17 110Q59 92 77 76T130 67V110Z"/>
 <path fill="#726abd" d="M39 110Q90 87 130 90V110Z"/>
 </>:kind==='away'?<>
 <circle cx="99" cy="27" r="16" fill="#ffefbb"/>
 <path stroke="#5f9ac4" strokeWidth="2" fill="none" d="M44 32q5-3 9 2 2-6 9-6M63 20q4-2 7 1 2-5 7-4"/>
 <path fill="#a6cff4" d="M17 110V73H31V54H48V85H58V44H74V65H97V52H130V110Z"/>
 <path fill="#75b1e5" d="M37 110V86H67V62H84V78H95V41H114V69H130V110Z"/>
 <path fill="none" stroke="#e3f5ff" strokeWidth="4" strokeDasharray="4 5" d="M101 48v48m7-48v48M74 69v28"/>
 <path fill="#508dce" d="M8 110q50-21 122-14v14Z"/>
 </>:<>
 <circle cx="92" cy="26" r="17" fill="#fff5cd"/>
 <path fill="#ffcc8a" d="M0 110Q51 48 84 64T130 48V110Z"/>
 <path fill="#eea265" d="M0 110Q74 94 130 70V110Z"/>
 <path fill="#fff6dc" d="M45 99V65L67 44 89 65V99Z"/>
 <path fill="#e5874f" d="M89 99V65H116V99Z"/>
 <path fill="#bf6347" d="M65 44H96L121 68H89Z"/>
 <path fill="none" stroke="#da6c40" strokeWidth="5" strokeLinecap="round" d="M41 68 66 44 90 68"/>
 <path fill="#a85943" d="M60 99V78H73V99Z"/><path fill="#fff4b3" d="M96 77H107V87H96Z"/>
 <path fill="#cc7343" d="M16 110Q73 91 130 99V110Z"/>
 </>}
 </svg>
}

function Execution({run}:{run:Run}){
 const done=run.actions.filter(a=>a.status!=='pending').length
 const successes=run.actions.filter(a=>a.status==='success').length
 return <>
 <div className="progressLine" aria-live="polite"><strong className={run.status}>{label[run.status]}</strong>
 <progress aria-label="已处理动作" value={done} max={run.actions.length||1}/><b>已处理 {done} / {run.actions.length}</b><small>成功 {successes} 项</small></div>
 <div className="basis"><Lightbulb/><div><b>策略判断</b>　{run.explanation}</div></div>
 {run.operator&&<p>操作者 {run.operator}</p>}
 <div className="steps" key={run.id}>{run.actions.map((a,i)=>
 <div key={i} className={'result '+a.status}>
 <i>{a.status==='success'?<Check/>:i+1}</i><b title={a.action}>{actionText(a.action)}</b>
 <span>{a.status==='pending'?(done===i?'执行中':'等待执行'):label[a.status]+(a.reason?' · '+a.reason:'')}</span>
 </div>)}</div>
 </>
}

const examples:Record<string,Env>={
 '夏日傍晚':{indoor:32,outdoor:35,humidity:75,season:'夏季',lux:80,online:true},
 '冬日清晨':{indoor:14,outdoor:5,humidity:45,season:'冬季',lux:250,online:true},
 '春日午后':{indoor:23,outdoor:24,humidity:55,season:'春季',lux:600,online:true}
}
const fields=[
 ['indoor','室内','°C',-30,60,Thermometer],['outdoor','室外','°C',-60,70,CloudSun],
 ['humidity','湿度','%',0,100,Droplets],['lux','光照','lx',0,200000,Sun]
] as const

type Draft=Pick<Env,'season'|'online'|'occupied'> & Record<typeof fields[number][0],string|number>
function Environment({cfg,waiting,latest,lastAuto}:{cfg:Config,waiting:boolean,latest:()=>void,lastAuto?:RecordHead}){
 const {environment:synced,rule,devices,eventId}=useHome(s=>s.snap)
 // The POST response can arrive before the matching WebSocket snapshot.
 const [confirmed,confirmSample]=useState<Env>()
 const environment=confirmed?.time&&confirmed.time>(synced.time||0)?confirmed:synced
 const [draft,edit]=useState<Draft>(),[posting,lock]=useState(false)
 const [now,tick]=useState(()=>Date.now()/1000)
 useEffect(()=>{
  const timer=setInterval(()=>tick(Date.now()/1000),1000)
  return()=>clearInterval(timer)
 },[])
 const env=draft||(environment.time?environment:{...examples['夏日傍晚'],occupied:true})
 const {maxAge,dark,bright,dryStart,dryStop,humidifyBelow,dehumidifyAbove}=cfg.automation
 const hasHumidity=devices.some(d=>d.furnitureId&&(d.type==='humidifier'||d.type==='dehumidifier'))
 const held=devices.filter(d=>d.furnitureId&&(d.hold_pinned||d.hold>now))
 const fresh=!!environment.time&&environment.online&&now-environment.time<=maxAge
 const state=!environment.time?'还没有采样':!environment.online?'读数无效':fresh?'有效采样':now-environment.time>300?'读数过期，请重新采样':'历史读数'
 const disabled=waiting||posting||eventId<0
 const away=fresh&&environment.occupied===false
 const band=rule.away||!fresh||away?-1:environment.lux<dark?0:environment.lux>bright?2:1
 const reason=lastAuto&&lastAuto.time>=(environment.time||0)&&lastAuto.status!=='pending'?
  '最近自动调节 · '+date(lastAuto.time)+' · '+label[lastAuto.status]:rule.reason
 async function submit(form:HTMLFormElement){
  const {season,online,occupied}=env
  const values=new FormData(form)
  lock(true)
  try{
   const reading=await api<Env>('env/latest','POST',{season,online,occupied,...Object.fromEntries(fields.map(([k])=>[k,Number(values.get(k))]))})
   confirmSample(reading)
   edit(undefined)
   if(rule.enabled||hasHumidity)latest()
  }catch(e){report(e)}finally{lock(false)}
 }
 async function toggle(enabled:boolean){
  lock(true)
  try{await api('automation?enabled='+enabled,'PUT');if(enabled)latest()}
  catch(e){report(e)}finally{lock(false)}
 }
 return <div className="environment">
 <section><div className="row"><h2>模拟环境</h2><small className={fresh?'success':''}>{environment.time?'最近采样 '+sampleDate(environment.time)+' · ':''}{state}</small></div>
 <form onSubmit={e=>{e.preventDefault();submit(e.currentTarget)}}>
 <fieldset disabled={posting}>
 <div className="examples">{Object.entries(examples).map(([name,v])=><button type="button" key={name} onClick={()=>edit({...v,occupied:env.occupied})}>{name}</button>)}</div>
 <div className="presence" role="group" aria-label="全屋在家状态"><b>全屋</b>
 {([true,false,null] as const).map((v,i)=><button key={i} type="button" aria-pressed={(env.occupied??null)===v} onClick={()=>edit({...env,occupied:v})}>{['有人','无人','未知'][i]}</button>)}
 </div>
 <div className="row"><label>季节<select value={env.season} onChange={e=>edit({...env,season:e.target.value})}>{['春季','夏季','秋季','冬季'].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>读数有效<input type="checkbox" checked={env.online} onChange={e=>edit({...env,online:e.target.checked})}/></label></div>
 <div className="samples">{fields.map(([k,name,unit,min,max,Icon])=><label key={k}>
 <span><Icon/>{name}</span><input required type="number" name={k} aria-label={name+' '+unit} min={min} max={max} step="any" value={env[k]}
 onChange={e=>edit({...env,[k]:e.target.value})}/>{unit}</label>)}</div>
 </fieldset>
 {draft&&<div className="draftNotice">尚未提交，场景仍按上次采样执行<button type="button" disabled={posting} onClick={()=>edit(undefined)}>撤销</button></div>}
 <button className="primary" disabled={disabled}>提交环境读数</button>
 </form></section>
 <section className="automation">
 <label><Zap/>环境自适应<input type="checkbox" aria-label="采样时自动调节灯光与空调" disabled={disabled} checked={!!rule.enabled} onChange={e=>toggle(e.target.checked)}/></label>
 <p>手动场景只使用最近 5 分钟的有效采样，过期仅跳过温控。自动控制使用最近 {maxAge} 秒内的有效采样。启用环境自适应时，无人会关闭灯和空调，手动接管优先。</p>
 <p className="dryRule">{away?'已采样为无人。启用环境自适应时关闭灯光和空调。':environment.time&&environment.occupied==null?'在家状态未知，仅按光照和温度调节。':
 '有人时温控优先。无需制冷或制热时，湿度达到 '+dryStart+'% 开始除湿，降至 '+dryStop+'% 停止。'}</p>
 {hasHumidity&&<p>独立湿度控制：低于 {humidifyBelow}% 开加湿器，高于 {dehumidifyAbove}% 开除湿器，区间内两台关闭。手动接管期间保留手动设置。</p>}
 <div className="luxBands">{['低于 '+dark+' lx',dark+'–'+bright+' lx','高于 '+bright+' lx'].map((text,i)=>
 <span key={i} aria-current={band===i}>{text}<b>{['开灯','保持','关灯'][i]}</b></span>)}</div>
 <p className="autoReason" role="status">{posting?'正在提交…':rule.away?'离家中，采样只更新读数，执行回家后恢复自动调节。':!rule.enabled&&!hasHumidity?'自动调节已暂停':waiting?'场景执行中，详情见执行记录':environment.time&&environment.online&&!fresh?'等待新的有效采样。页面仍显示上次采样。':reason}</p>
 {held.map(d=><div className="held" key={d.id}>{d.name} · {d.hold_pinned?'持续手动接管':'手动接管中，剩余 '+Math.ceil(d.hold-now)+' 秒'}</div>)}
 </section></div>
}

export function Scenes({cfg,initialRun='',admin,reload}:{cfg:Config,initialRun?:string,admin:boolean,reload:()=>Promise<void>}){
 const [editing,edit]=useState<string|null>(null)
 const away=useHome(s=>s.snap.rule.away)
 const eventId=useHome(s=>s.snap.eventId)
 const environment=useHome(s=>s.snap.environment)
 const [runs,set]=useState<RecordHead[]>([]),[rid,choose]=useState(initialRun),[run,detail]=useState<Run>()
 const [starting,lock]=useState(false),[ready,loaded]=useState(false)
 const key=rid||runs[0]?.id
 const waiting=starting||runs.some(r=>r.status==='pending')
 useEffect(()=>{
  let alive=true
  api<RecordHead[]>('scene-runs').then(async r=>{
   if(!alive)return
   set(r);loaded(true)
   const target=rid||r[0]?.id
   if(target){const data=await api<Run>('scene-runs/'+target);if(alive)detail(data)}
  }).catch(e=>{if(alive)report(e)})
  return()=>{alive=false}
 },[rid,eventId])
 async function trigger(k:string){
  lock(true)
  try{choose((await startScene(k)).runId)}catch(e){report(e)}finally{lock(false)}
 }
 return <div className="scenePage">
 <div className="sceneLeft">
 <div className="row"><h1>一键场景</h1><small>{waiting?'场景执行中，请稍候':'手动接管中的设备会跳过自动动作'}</small></div>
 <p className="modeNote">{away?'离家中 · 已暂停环境自动调节，手动控制仍可用。执行回家后恢复。':'离家模式未开启 · 离家会暂停环境自动调节，手动接管的设备保持原状。'}</p>
 <div className="launchers">{Object.entries(cfg.scenes).filter(([,v])=>!v.steps).map(([k,v])=>
 <button key={k} className={k} aria-label={v.name} disabled={waiting||!ready} onClick={()=>trigger(k)}>
 <Landscape kind={k}/><b>{v.name}</b><small>{sceneScope(k,v)}{k==='evening'?' · 19:00–20:00':''}<br/>间隔 {v.delayMs||0} ms</small><i><Play/></i>
 </button>)}</div>
 <section className="customList">
 <div className="row"><h2>{editing===null?'自定义场景':editing?'编辑自定义场景':'新建自定义场景'}</h2>{admin&&editing===null&&<button onClick={()=>edit('')}>＋ 新建场景</button>}</div>
 {Object.entries(cfg.scenes).map(([k,v])=>v.steps&&<div key={k} className="sequenceTools">
  <b>{v.name}</b><small>{v.steps.length} 个动作</small>
  {admin&&<button disabled={editing!==null} onClick={()=>edit(k)}>编辑</button>}
  <button disabled={waiting||!ready} onClick={()=>trigger(k)}>执行场景</button>
 </div>)}
 {admin&&editing!==null&&<SceneEditor cfg={cfg} reload={reload} sceneKey={editing} close={()=>edit(null)}/>}
 </section>
 <section className="records">
 <div className="row"><h2><History/>执行记录</h2>
 {runs.length>0&&<select aria-label="执行记录" value={key} onChange={e=>choose(e.target.value)}>
 {runs.map(r=><option key={r.id} value={r.id}>{new Date(r.time*1000).toLocaleString()} · {cfg.scenes[r.scene]?.name||label[r.scene]||r.explanation.split(' · ')[0]} · {label[r.status]}</option>)}</select>}</div>
 {!ready?<p>正在读取记录…</p>:!key?<div className="noRuns"><Clock/><b>暂无执行记录</b><p>提交环境读数，再选择上方场景查看每一步结果。</p></div>:
 run?.id===key?<Execution run={run}/>:<p>正在读取动作…</p>}
 {rid&&rid!==runs[0]?.id&&<button className="latestRun" onClick={()=>choose('')}>查看最新记录<ChevronRight/></button>}
 </section></div>
 {admin?<Environment cfg={cfg} waiting={waiting} latest={()=>choose('')} lastAuto={runs.find(r=>r.scene==='adaptive')}/>:
 <div className="environment"><section><h2>环境读数</h2>
 {environment.time?<><p>上次采样 {sampleDate(environment.time)}{!environment.online?' · 读数无效':''}</p>
 <dl>{fields.map(([key,name,unit])=><div key={key}><dt>{name}</dt><dd>{environment[key]} {unit}</dd></div>)}</dl></>:
 <p>暂无环境读数。</p>}
 </section></div>}
 </div>
}
