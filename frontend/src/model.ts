import {create} from 'zustand'
export type Point=[number,number]
export type Wall={start:Point,end:Point}
export type Room={id:string,name:string}
export type Role='admin'|'member'|'guest'
export type Member={id:number,username:string,role:Role,active:boolean}
export type Session={ok:boolean,demo:boolean,member:Member|null}
export const roleNames:Record<Role,string>={admin:'管理员',member:'普通成员',guest:'访客'}
export type Template=Room & {icon:string,width:number,height:number,color:string,deviceType?:string}
export type Item=Room & {typeId:string,roomId:string,x:number,y:number,rotation:number,width:number,height:number,deviceId?:string|null,unbound?:boolean}
export type Plan={version:number,walls:Wall[],furniture:Item[]}
export type Value=boolean|string|number
export type Device=Room & {type:string,room:string,state:Record<string,Value>,version:number,online:boolean,updated:number,sync:number,hold:number,hold_pinned?:boolean,fault:string,furnitureId:string}
export type SceneStep={device:string,capability:string,value:Value,delayMs:number}
export type SceneConfig={name:string,steps?:SceneStep[],room?:string|null,delayMs?:number,opening?:number,brightness?:number,colorTemp?:number,continueOnError:boolean}
export const sceneScope=(key:string,scene:SceneConfig)=>scene.steps?scene.steps.length+' 个动作':key==='sleep'&&scene.room?
 scene.room+'休息 · 全屋收尾':scene.room||'全屋'
export type Config={furniture:Template[],capabilities:Record<string,Record<string,boolean|number[]|string[]|null>>,scenes:Record<string,SceneConfig>,automation:{maxAge:number,dark:number,bright:number,dryStart:number,dryStop:number,humidifyBelow:number,dehumidifyAbove:number}}
export type Env={season:string,indoor:number,outdoor:number,lux:number,humidity:number,online:boolean,time?:number,occupied?:boolean|null}
export type Command={source?:string,id:string,device:string,status:string,reason:string,capability:string,operator?:string|null}
export type HouseControls={door:boolean,breaker:boolean}
export const entranceLabel=(open?:boolean)=>open===undefined?'状态待同步':open?'已解锁 · 门已打开':'已上锁 · 门已关闭'
export type Snapshot={controls?:HouseControls,eventId:number,devices:Device[],commands:Command[],rule:{away?:number,enabled:number,reason:string},environment:Env}
export const empty:Plan={version:0,walls:[],furniture:[]}
export const useHome=create<{snap:Snapshot;online:boolean;error:string}>(()=>({
 snap:{eventId:-1,devices:[],commands:[],rule:{enabled:0,reason:''},environment:{} as Env},online:false,error:''
}))
export const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),
 byte=>byte.toString(16).padStart(2,'0')).join('')
export const date=(s:number)=>new Date(s*1000).toLocaleTimeString('zh-CN',{hour12:false})
export const sampleDate=(s:number)=>new Date(s*1000).toLocaleString('zh-CN',{
 month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false
})
export const label:Record<string,string>={power:'电源',brightness:'亮度 %',colorTemp:'色温 K',temperature:'设定温度 °C',mode:'模式',fan:'风速',opening:'开度 %',indoor:'室温 °C',humidity:'湿度 %',success:'成功',failed:'失败',partial:'部分完成',skipped:'跳过',pending:'执行中',timeout:'超时',interrupted:'已中断',adaptive:'环境自适应',home:'回家',away:'离家',sleep:'睡眠',evening:'晚间'}
export const valueText=(v:Value)=>typeof v==='boolean'?v?'开':'关':v??'暂无'
export const summary=(d:Pick<Device,'online'|'sync'|'type'|'state'>)=>{
  if(!d.online) return '离线'
  if(d.sync) return '待同步'
  if(d.state.power===false) return '已关'
  if(d.type==='water-heater')return d.state.temperature+'°C'
  if(d.type==='bath-heater'||d.type==='smart-toilet')return String(d.state.mode)
  if(d.type==='exhaust')return String(d.state.fan)
  if(d.type==='ac') return d.state.mode==='除湿'?'除湿':d.state.temperature+'°C'
  if(d.type==='sensor') return (d.state.indoor??'—')+'°C'
 if(typeof d.state.power==='boolean'&&Object.keys(d.state).length===1) return d.state.power?'运行中':'已关'
  return (d.state.brightness??d.state.opening)+'%'
}
export const report=(e:unknown)=>useHome.setState({error:e instanceof Error?e.message:String(e)})
export class ApiError extends Error{
 constructor(message:string,readonly status:number){super(message)}
}
export async function api<T=unknown>(path:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{
 const r=await fetch('/api/'+path,{method,signal,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)})
 const data=await r.json()
 if(!r.ok){
  if(r.status===401&&path!=='session')window.dispatchEvent(new Event('signed-out'))
  throw new ApiError(data.message||'请求失败',r.status)
 }
 return data
}
export function channel(onConfiguration:()=>void){
 let closed=false,ws:WebSocket,retry:number
 const refresh=async()=>{
  const snap=await api<Snapshot>('devices')
  if(!closed&&snap.eventId>=useHome.getState().snap.eventId)useHome.setState({snap})
 }
 function connect(){
  ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws/state')
  ws.onopen=()=>{useHome.setState({online:true});refresh().catch(report)}
  ws.onmessage=e=>{
   const event=JSON.parse(e.data)
   if(event.type==='configuration.updated'||event.type==='snapshot')onConfiguration()
   if(event.eventId!==useHome.getState().snap.eventId)refresh().catch(report)
  }
  ws.onclose=()=>{useHome.setState({online:false});if(!closed)retry=window.setTimeout(connect,1500)}
 }
 connect()
 const timer=setInterval(()=>{if(!useHome.getState().online)refresh().catch(report)},2500)
 return ()=>{closed=true;clearInterval(timer);clearTimeout(retry);ws.close()}
}
export function snapPoint(x:number,y:number):Point{
 const bound=(v:number)=>Math.min(50,Math.max(0,Math.round(v*10)/10))
 return [bound(x),bound(y)]
}
export function createItem(t:Template,roomId:string,[x,y]:Point):Item{
 return {id:id(),name:t.name,typeId:t.id,width:t.width,height:t.height,rotation:0,x,y,roomId}
}
export function download(plan:Plan){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify({formatVersion:1,furniture:plan.furniture},null,2)],{type:'application/json'}))
 link.download='furniture.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
