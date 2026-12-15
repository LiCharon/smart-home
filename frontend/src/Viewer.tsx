import {useLayoutEffect,useState,useRef,type RefObject} from 'react'
import {Canvas,useThree,useFrame} from '@react-three/fiber'
import {OrbitControls} from '@react-three/drei'
import {Vector3} from 'three'
import {sizes} from './pics'
import {Product} from './Product'
import {B} from './Models'
import {entranceLabel,summary,useHome,type Plan,type Template} from './model'
const bathPins:Record<string,number>={'water-heater':2.31,'bath-heater':2.51,'exhaust':2.28,'towel-warmer':1.53,'smart-toilet':0.66,'mirror-light':2.07}
type Props={plan:Plan;types:Template[];select:(id:string)=>void;selected:string}
function Room({plan,types,select,night,overlay}:{night:boolean;overlay:RefObject<HTMLDivElement|null>}&Props){
 const devices=useHome(s=>s.snap.devices)
 const entranceOpen=useHome(s=>s.snap.controls?.door)
 const w=Math.max(10,...plan.walls.flatMap(l=>[l.start[0],l.end[0]]),...plan.furniture.map(o=>o.x+o.width/2))
 const h=Math.max(8.5,...plan.walls.flatMap(l=>[l.start[1],l.end[1]]),...plan.furniture.map(o=>o.y+o.height/2))
 useFrame(({camera,size})=>{
  const occupied:number[][]=[]
  for(const btn of overlay.current?.querySelectorAll<HTMLElement>('[data-item]')||[]){
   const o=plan.furniture.find(v=>v.id===btn.dataset.item)
   if(!o)continue
   const v=new Vector3(o.x,o.id==='entry'?2.25:types.find(t=>t.id===o.typeId)?.icon==='sensor'?.92:o.typeId==='curtain'?2.55:o.typeId==='ac'?2.3:o.typeId==='floor-lamp'?1.72:o.typeId==='washer'?1:o.typeId==='purifier'?.83:o.typeId==='smart-tv'?1.2:o.typeId==='fridge'?1.86:o.typeId==='humidifier'?.49:o.typeId==='dehumidifier'?.64:bathPins[o.typeId]??2.75,o.y).project(camera)
   const x=(1+v.x)*size.width/2
   let y=(1-v.y)*size.height/2
   const full=o.id==='entry'||!!btn.closest('.controlDesk')
   const w=full?btn.offsetWidth+3:16,h=full?btn.offsetHeight+3:16
   while(occupied.some(([a,b,width,height])=>Math.abs(a-x)<(w+width)/2&&Math.abs(b-y)<(h+height)/2))y-=h
   occupied.push([x,y,w,h])
   btn.style.left=x+'px';btn.style.top=y+'px'
  }
 })
 const size=useThree(s=>s.size),get=useThree(s=>s.get)
 useLayoutEffect(()=>{const c=get().camera;c.zoom=Math.min(size.width/(w+h*.65),size.height/(h*.7+w*.36+3.6));c.updateProjectionMatrix()},[size,get,w,h])
 return <>
 <hemisphereLight args={night?['#99b6ec','#abadd1',.42]:['#f6f8ff','#ffe4d4',1.35]}/>
 <directionalLight position={[5,11,7]} intensity={night?.34:1.63} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-camera-left={-14} shadow-camera-right={14} shadow-camera-top={14} shadow-camera-bottom={-14} shadow-bias={-.0003}/>
 <B p={[w/2,-.11,h/2]} s={[w+.16,.2,h+.16]} c="#c3976d"/>
 {Array.from({length:32},(_,i)=><B key={i} p={[w/2,0,h*(i+.5)/32]} s={[w,.025,h/32-.008]} c={['#d9b890','#d4ae86','#dbbd99'][i%3]}/>)}
 {plan.walls.map(({start:[x,y],end:[a,b]},i)=>{
  const height=y===0&&b===0||x===0&&a===0?2.9:.85
  return <B key={i} p={[(x+a)/2,height/2,(y+b)/2]} s={[Math.hypot(a-x,b-y),height,.13]} a={[0,-Math.atan2(b-y,a-x),0]} c="#d9ded5"/>
 })}
 {plan.furniture.map(o=>{
  const d=devices.find(v=>v.id===o.deviceId),t=types.find(q=>q.id===o.typeId)
  const kind=t?.icon||o.typeId,dim=sizes[kind]
  return <group key={o.id} position={[o.x,0,o.y]} rotation={[0,-o.rotation*Math.PI/180,0]} scale={[o.width/(dim?.[0]||1),1,o.height/(dim?.[1]||1)]} onClick={e=>{e.stopPropagation();if(e.delta<5)select(o.id)}}>
   {dim?<Product kind={kind} state={o.id==='entry'?{open:!!entranceOpen}:d?.state}/>:<B p={[0,.25,0]} s={[1,.5,1]} c={t?.color}/>}
  </group>
 })}
 <OrbitControls makeDefault target={[w/2,.86,h/2]} maxPolarAngle={1.43} enableDamping={false} minZoom={6} maxZoom={340}/>
 </>
}
export default function Viewer(props:Props){
 const overlay=useRef<HTMLDivElement>(null),devices=useHome(s=>s.snap.devices)
 const entranceOpen=useHome(s=>s.snap.controls?.door)
 const [night,setNight]=useState(false),[reset,setReset]=useState(0)
 return <div className={'canvas '+(night?'night':'')}><Canvas key={reset} orthographic frameloop="demand" shadows camera={{position:[11,12,17],near:.1,far:160}}><Room {...props} night={night} overlay={overlay}/></Canvas>
 <div ref={overlay} className="overlay">{props.plan.furniture.map(o=>{
  const d=devices.find(v=>v.id===o.deviceId)
  if(o.id==='entry'&&(props.types.find(t=>t.id===o.typeId)?.icon||o.typeId)==='door')
   return <span key={o.id} data-item={o.id} className="doorPin" data-open={entranceOpen} aria-live="polite">
    入户门 · {entranceLabel(entranceOpen)}
   </span>
  return d?<button key={o.id} data-item={o.id} className={'pin '+(props.selected===o.id?'active':'')} onClick={()=>props.select(o.id)}>{o.name} · {summary(d)}</button>:null
 })}</div>
 <div className="zoom"><button onClick={()=>setNight(!night)}>{night?'切到日间':'切到傍晚'}</button><button onClick={()=>setReset(reset+1)}>复位视角</button></div></div>
}
