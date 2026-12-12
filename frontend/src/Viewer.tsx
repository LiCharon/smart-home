import {useLayoutEffect,useState,useRef,type RefObject} from 'react'
import {Canvas,useThree,useFrame} from '@react-three/fiber'
import {OrbitControls} from '@react-three/drei'
import {Vector3} from 'three'
import {B,ObjectModel} from './Models'
import {summary,useHome,type Plan,type Template} from './model'
type Props={plan:Plan;types:Template[];select:(id:string)=>void;selected:string}
function Room({plan,types,select,night,overlay}:{night:boolean;overlay:RefObject<HTMLDivElement|null>}&Props){
 const devices=useHome(s=>s.snap.devices)
 const w=Math.max(10,...plan.walls.flatMap(l=>[l.start[0],l.end[0]]),...plan.furniture.map(o=>o.x+o.width/2))
 const h=Math.max(8.5,...plan.walls.flatMap(l=>[l.start[1],l.end[1]]),...plan.furniture.map(o=>o.y+o.height/2))
 useFrame(({camera,size})=>{
  const occupied:number[][]=[]
  for(const btn of overlay.current?.querySelectorAll('button')||[]){
   const o=plan.furniture.find(v=>v.id===btn.dataset.item)
   if(!o)continue
   const v=new Vector3(o.x,o.typeId==='sensor'?1.15:o.typeId==='curtain'?2.86:3.1,o.y).project(camera)
   const x=(1+v.x)*size.width/2
   let y=(1-v.y)*size.height/2
   while(occupied.some(([a,b])=>Math.abs(a-x)<100&&Math.abs(b-y)<34))y-=35
   occupied.push([x,y])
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
  const icon=t?.icon||o.typeId,kind=icon==='lamp'?'light':icon==='seat'?'chair':icon
  const dims:Record<string,number[]>={sofa:[2.68,1.04],light:[.4,.4],ac:[1.34,.35],table:[1.42,.76],plant:[.65,.65],chair:[.9,.94]}
  const dim=dims[kind],state=d?.state
  return <group key={o.id} position={[o.x,0,o.y]} rotation={[0,-o.rotation*Math.PI/180,0]} onClick={e=>{e.stopPropagation();if(e.delta<5)select(o.id)}}>
   {dim?<group scale={[o.width/dim[0],1,o.height/dim[1]]}><ObjectModel id={kind} dev={{light:{on:!!state?.power,value:Number(state?.brightness??80)},ac:{on:!!state?.power}}}/></group>:
   kind==='curtain'?[-1,1].map(m=>{const span=o.width*(1-Number(state?.opening??0)*.009)/2;return <B key={m} p={[m*(o.width-span)/2,1.28,0]} s={[span,2.55,o.height]} c={t?.color}/>}):
   <><B p={[0,.32,0]} s={[o.width,.62,o.height]} c={t?.color} r={.045}/>
   {kind==='bed'&&<B p={[0,.69,-o.height*.32]} s={[o.width*.85,.18,o.height*.23]} r={.08}/>}
   {kind==='tv'&&<B p={[0,1.25,0]} s={[.11,1.1,o.height*.92]} c="#263f46"/>}</>}
  </group>
 })}
 <OrbitControls makeDefault target={[w/2,.86,h/2]} maxPolarAngle={1.43} enableDamping={false} minZoom={6} maxZoom={340}/>
 </>
}
export default function Viewer(props:Props){
 const overlay=useRef<HTMLDivElement>(null),devices=useHome(s=>s.snap.devices)
 const [night,setNight]=useState(false),[reset,setReset]=useState(0)
 return <div className={'canvas '+(night?'night':'')}><Canvas key={reset} orthographic frameloop="demand" shadows camera={{position:[11,12,17],near:.1,far:160}}><Room {...props} night={night} overlay={overlay}/></Canvas>
 <div ref={overlay} className="overlay">{props.plan.furniture.map(o=>{
  const d=devices.find(v=>v.id===o.deviceId)
  return d?<button key={o.id} data-item={o.id} className={'pin '+(props.selected===o.id?'active':'')} onClick={()=>props.select(o.id)}>{o.name} · {summary(d)}</button>:null
 })}</div>
 <div className="zoom"><button onClick={()=>setNight(!night)}>{night?'切到日间':'切到傍晚'}</button><button onClick={()=>setReset(reset+1)}>复位视角</button></div></div>
}
