import {useEffect,useState} from 'react'
import {LogOut} from 'lucide-react'
import {api,date,id,label,report,summary,type Config,type Device,type Member,type Value} from './model'
import {DeviceSettings} from './Devices'
import mark from './qiju.svg'
import './admin.css'

type GuestDevice=Pick<Device,'id'|'name'|'type'|'online'|'sync'|'state'|'updated'> & {
 blocked:string,rules:Config['capabilities'][string]
}
type Access={status:string,expires:number|null,devices:GuestDevice[]}

export function Guest({member,exit}:{member:Member,exit:()=>void}){
 const [access,set]=useState<Access>()
 const [busy,lock]=useState('')
 const [message,note]=useState('')
 const [revision,reload]=useState(0)
 useEffect(()=>{
  let active=true,timer=0
  async function refresh(){
   try{
    const state=await api<Access>('guest/devices')
    if(active)set(state)
   }catch(error){if(active){set(undefined);report(error)}}
   finally{if(active)timer=window.setTimeout(refresh,2000)}
  }
  void refresh()
  return()=>{active=false;window.clearTimeout(timer)}
 },[revision])
 async function send(device:GuestDevice,capability:string,value:Value){
  lock(device.id);note('等待设备确认…')
  try{
   const result=await api<{status:string,reason:string}>('guest/devices/'+device.id+'/commands','POST',{capability,value,requestId:id()})
   note(label[result.status]+' · '+result.reason)
  }catch(e){note('操作未完成');report(e)}
  finally{lock('');reload(v=>v+1)}
 }
 return <>
  <header><div className="brand"><img width="36" src={mark} alt=""/>智能家居系统</div>
   <div className="row"><small>{member.username} · 访客</small><button aria-label="退出登录" onClick={exit}><LogOut/></button></div>
  </header>
  <main className="adminPage guestPage">
   <h1>设备状态</h1>
   <p>{!access?'正在读取设备状态…':access.status==='expired'?'授权已到期，请联系管理员。':
     !access.devices.length?'暂无授权设备，请联系管理员。':access.expires?'授权有效至 '+new Date(access.expires*1000).toLocaleString():'长期授权'}</p>
   <p role="status">{message}</p>
   <ul className="guestDevices">{access?.devices.map(d=>{
    const disabled=!!busy||!d.online||!!d.sync
    return <li key={d.id}>
     <div className="row"><b>{d.name}</b><span>{summary(d)}</span></div>
     <small>更新于 {date(d.updated)} · {d.blocked||'可控制'}</small>
     {d.type==='sensor'&&d.state.humidity!=null&&<span>湿度 {d.state.humidity}%</span>}
     {!d.blocked&&<>
      {typeof d.state.power==='boolean'&&<button className="primary" role="switch" aria-checked={d.state.power} aria-label={d.name+'开关'}
       disabled={disabled} onClick={()=>send(d,'power',!d.state.power)}>{d.state.power?'关闭':'开启'}</button>}
      <DeviceSettings d={d} rules={d.rules} disabled={disabled} send={(cap,v)=>send(d,cap,v)}/>
     </>}
    </li>
   })}</ul>
  </main>
 </>
}
