import {useRef,useState,type PointerEvent} from 'react'
import {Minus,Plus,Scan} from 'lucide-react'
import {snapPoint,summary,useHome,type Item,type Plan,type Point,type Template} from './model'

type Props={plan:Plan;types:Template[];select:(id:string)=>void;selected:string;draw:boolean;edit:boolean;
 change:(next:Plan)=>void;add:(type:string,p:Point)=>void;stop:()=>void}
export function Board({plan,types,select,selected,draw,edit,change,add,stop}:Props){
 const devices=useHome(s=>s.snap.devices)
 const svg=useRef<SVGSVGElement>(null)
 const [start,setStart]=useState<Point>(),[cursor,setCursor]=useState<Point>()
 const [box,setBox]=useState([-1,-1,12,10.5])
 const [preview,setPreview]=useState<Plan>()
 const gesture=useRef<{id:string,p:Point,left:number,top:number}|undefined>(undefined)
 const [x,y,w,h]=box
 function at(e:{clientX:number;clientY:number}):Point{
  const v=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
  return snapPoint(v.x,v.y)
 }
 function zoom(z:number){
  const scale=Math.min(50/w,Math.max(3/w,z))
  setBox([x+w*(1-scale)/2,y+h*(1-scale)/2,w*scale,h*scale])
 }
 function down(e:PointerEvent<SVGSVGElement>){
  const p=at(e)
  const id=(e.target as Element).closest('[data-id]')?.getAttribute('data-id')||''
  if(draw&&e.button===0){
   if(start&&String(p)!==String(start))change({...plan,walls:[...plan.walls,{start,end:p}]})
   setStart(p);return
  }
  select(id)
  if(!edit&&id)return
  gesture.current={id,p,left:e.clientX,top:e.clientY}
  e.currentTarget.setPointerCapture(e.pointerId)
 }
 function move(e:PointerEvent<SVGSVGElement>){
  const p=at(e),g=gesture.current
  if(draw)setCursor(p)
  if(!g)return
  if(!g.id){
   const scale=svg.current!.getScreenCTM()!.a
   setBox([x-(e.clientX-g.left)/scale,y-(e.clientY-g.top)/scale,w,h])
   g.left=e.clientX;g.top=e.clientY
   return
  }
  const shift=([a,b]:Point)=>snapPoint(a+p[0]-g.p[0],b+p[1]-g.p[1])
  setPreview({...plan,walls:plan.walls.map((a,i)=>g.id==='wall:'+i?{start:shift(a.start),end:shift(a.end)}:a),
   furniture:plan.furniture.map(o=>{if(o.id!==g.id)return o;const [x,y]=shift([o.x,o.y]);return {...o,x,y}})})
 }
 const shown=preview||plan
 function symbol(o:Item){
  const type=types.find(t=>t.id===o.typeId),d=devices.find(d=>d.id===o.deviceId)
  const a=o.width,b=o.height,color=type?.color||'#b38561',on=d?.state.power===true
  const icon=type?.icon
  return <g key={o.id} data-id={o.id} transform={'translate('+o.x+' '+o.y+')'} style={{cursor:'pointer'}}>
   <g transform={'rotate('+o.rotation+')'} stroke={selected===o.id?'#0b6259':color} strokeWidth={selected===o.id?.065:.023} fill={color} fillOpacity={.35}>
   {icon==='lamp'||icon==='plant'||icon==='sensor'?<>
    {on&&<circle r="1.3" fill="url(#shine)" fillOpacity="1" stroke="none" pointerEvents="none"/>}
    <circle r={a/2} fill={on?'#ffce4f':color} fillOpacity={on?1:.35}/></>:<>
    <rect x={-a/2} y={-b/2} width={a} height={b} rx=".06"/>
    {['sofa','bed','chair','seat'].includes(icon||'')&&<>
     <rect x={-a*.44} y={-b*.42} width={a*.88} height={b*.23} rx=".04"/>
     <path d={'M0 '+(-b*.19)+'V'+b*.5}/></>}</>}
   </g>
   <text y={b/2+.24} className="caption">{o.name}{d?' · '+summary(d):''}</text>
  </g>
 }
 return <div className="canvas">
 <svg ref={svg} viewBox={box.join(' ')} className={'map '+(draw?'draw':'')} onPointerDown={down} onPointerMove={move}
 onPointerUp={()=>{if(preview)change(preview);setPreview(undefined);gesture.current=undefined}}
 onPointerCancel={()=>{gesture.current=undefined;setPreview(undefined)}} onWheel={e=>zoom(e.deltaY>0?1.12:.89)}
 onContextMenu={e=>{e.preventDefault();setStart(undefined);stop()}}
 onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.getData('text/plain'),at(e))}}>
 <defs><pattern id="grid" width=".5" height=".5" patternUnits="userSpaceOnUse"><path d="M.5 0H0V.5" stroke="#ccd8d3" strokeWidth=".014" fill="none"/></pattern>
 <radialGradient id="shine"><stop stopColor="#ffb828" stopOpacity=".62"/><stop offset="1" stopColor="#ffbb33" stopOpacity="0"/></radialGradient></defs>
 <rect x="-200" y="-200" width="400" height="400" fill="url(#grid)"/>
 <rect width="10" height="8.5" fill="#fcf9f0" fillOpacity=".5" stroke="#aabdb5" strokeWidth=".015" strokeDasharray=".12 .06"/>
 {shown.walls.map((s,i)=><line key={i} data-id={'wall:'+i} x1={s.start[0]} y1={s.start[1]} x2={s.end[0]} y2={s.end[1]} stroke={selected==='wall:'+i?'#079987':'#304841'} strokeWidth=".115" strokeLinecap="round"/>)}
 {shown.furniture.slice().sort((a,b)=>+!!a.deviceId-+!!b.deviceId).map(symbol)}
 {draw&&start&&cursor&&<><line x1={start[0]} y1={start[1]} x2={cursor[0]} y2={cursor[1]} stroke="#138971" strokeWidth=".085"/>
 <text x={cursor[0]} y={cursor[1]-.2} className="caption">{Math.hypot(cursor[0]-start[0],cursor[1]-start[1]).toFixed(2)} m</text></>}
 </svg>
 <div className="zoom"><button title="缩小" onClick={()=>zoom(1.2)}><Minus/></button><button onClick={()=>setBox([-1,-1,12,10.5])} title="复位"><Scan/></button><button title="放大" onClick={()=>zoom(.8)}><Plus/></button></div>
 <div className="tip">{draw?'依次点击墙体端点 · Esc 结束':edit?'从左侧拖入家具 · 拖动空白处平移':'点击设备控制 · 滚轮缩放'}</div></div>
}
