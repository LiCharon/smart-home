import {useEffect,useState} from 'react'
import {LogOut} from 'lucide-react'
import {api,date,report,summary,type Device,type Member} from './model'
import mark from './qiju.svg'
import './admin.css'

type GuestDevice=Pick<Device,'id'|'name'|'type'|'online'|'sync'|'state'|'updated'>

export function Guest({member,exit}:{member:Member,exit:()=>void}){
 const [devices,setDevices]=useState<GuestDevice[]>()
 useEffect(()=>{
  let active=true
  async function refresh(){
   try{
    const state=await api<GuestDevice[]>('guest/devices')
    if(active)setDevices(state)
   }catch(error){if(active)report(error)}
  }
  void refresh()
  const timer=window.setInterval(refresh,5000)
  return()=>{active=false;window.clearInterval(timer)}
 },[])
 return <>
  <header><div className="brand"><img width="36" src={mark} alt=""/>智能家居系统</div>
   <div className="row"><small>{member.username} · 访客</small><button aria-label="退出登录" onClick={exit}><LogOut/></button></div>
  </header>
  <main className="adminPage">
   <h1>设备状态</h1>
   {devices?devices.length===0&&<p>暂无已布放设备。</p>:<p>正在读取设备状态…</p>}
   <ul className="guestDevices">{devices?.map(device=><li key={device.id}>
    <b>{device.name}</b><span>{summary(device)}</span><small>更新于 {date(device.updated)}</small>
   </li>)}</ul>
  </main>
 </>
}
