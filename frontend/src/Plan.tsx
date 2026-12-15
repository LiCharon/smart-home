import {Floor} from './Floor'
import {snapWall} from './geometry'
import {top,sizes} from './pics'
import {useLayoutEffect,useEffect} from 'react'
import {useRef,useState,type PointerEvent} from 'react'
import {Minus,Plus,Scan} from 'lucide-react'
import {entranceLabel,snapPoint,summary,useHome,type Item,type Plan,type Point,type Template} from './model'

type Props={plan:Plan;types:Template[];select:(id:string)=>void;selected:string;draw:boolean;edit:boolean;
 change:(next:Plan)=>void;add:(type:string,p:Point)=>void;stop:()=>void;live?:(plan:Plan|null)=>void;decor?:boolean;measures?:boolean;labels?:boolean;tools?:React.ReactNode;highlight?:number}
export function Board({plan,types,select,selected,draw,edit,change,add,stop,decor=true,measures=false,live=()=>{},labels=true,tools,highlight}:Props){
 const devices=useHome(s=>s.snap.devices)
 const entranceOpen=useHome(s=>s.snap.controls?.door)
 const svg=useRef<SVGSVGElement>(null)
 const [start,setStart]=useState<Point>(),[cursor,setCursor]=useState<Point>()
 const [box,setBox]=useState([-1,-1.77,12,11.4])
 const [preview,setPreview]=useState<Plan>()
 const gesture=useRef<{id:string,p:Point,left:number,top:number}|undefined>(undefined)
 useEffect(()=>{if(!draw){setStart(undefined);setCursor(undefined)}},[draw])
 const [x,y,w,h]=box
 function at(e:{clientX:number;clientY:number}):Point{
  const v=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
  const p=snapPoint(v.x,v.y)
  return draw?snapWall(p,plan.walls,Math.min(.25,10/svg.current!.getScreenCTM()!.a),start):p
 }
 function zoom(z:number){
  const scale=Math.min(50/w,Math.max(3/w,z))
  setBox([x+w*(1-scale)/2,y+h*(1-scale)/2,w*scale,h*scale])
 }
 function down(e:PointerEvent<SVGSVGElement>){
  const p=at(e)
  const id=(e.target as Element).closest('[data-id]')?.getAttribute('data-id')||''
  if(e.button!==0)return
  if(draw){
   if(start&&String(p)!==String(start))change({...plan,walls:[...plan.walls,{start,end:p}]})
   setStart(p);setCursor(p);return
  }
  if(!edit){
   if(id||selected)select(id)
   if(id)return
  }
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
  const moving=plan.walls[Number(g.id.split(':')[1])]
  const offset=(i:0|1)=>{
   const d=p[i]-g.p[i]
   if(!moving)return d
   return Math.max(-Math.min(moving.start[i],moving.end[i]),Math.min(50-Math.max(moving.start[i],moving.end[i]),d))
  }
  const shift=([a,b]:Point):Point=>moving?[a+offset(0),b+offset(1)]:snapPoint(a+offset(0),b+offset(1))
  const next:Plan={...plan,walls:!moving?plan.walls:plan.walls.map((a,i)=>g.id==='wall:'+i?{start:shift(a.start),end:shift(a.end)}:a),
   furniture:plan.furniture.map(o=>{if(o.id!==g.id)return o;const [x,y]=shift([o.x,o.y]);return {...o,x,y}})};setPreview(next);live(next)
 }
 const shown=preview||plan
 function symbol(o:Item){
  const type=types.find(t=>t.id===o.typeId),d=devices.find(d=>d.id===o.deviceId)
  const a=o.width,b=o.height,color=type?.color||'#b38561',on=d?.state.power===true
  const kind=type?.icon||o.typeId,dim=sizes[kind]
  const entrance=o.id==='entry'&&kind==='door'
  const doorAngle=o.rotation*Math.PI/180
  const side=dim?Math.max(...dim)*(kind==='plant'?1.45:kind==='lamp'?1.22:1.06):1
  const sx=dim?side*a/dim[0]:a,sy=dim?side*b/dim[1]:b
  return <g key={o.id} transform={'translate('+o.x+' '+o.y+')'}>
   <g data-id={o.id} transform={'rotate('+o.rotation+')'} className="object">
   {on&&kind==='lamp'&&<circle r=".93" fill="url(#light)" pointerEvents="none"/>}
   {kind==='door'?<path d={'M'+(-a/2)+' 0v'+a+' a'+a+' '+a+' 0 0 0 '+a+' '+(-a)+'Z'} stroke="#805934" strokeWidth=".025" fill="#ffffff48"/>:null}
   {entrance&&entranceOpen?<><line x1={-a/2} x2={a/2} stroke="#9d4d11" strokeDasharray=".08 .04" strokeWidth=".04"/>
    <rect x={-a/2-b/2} y={0} width={b} height={a} fill="#cb9968" stroke="#9d4d11" strokeWidth=".025"/></>:
   kind==='window'||kind==='door'?<rect x={-a/2} y={-b/2} width={a} height={b} fill={kind==='window'?'#aed9fb':'#cb9968'} stroke="#47596b" strokeWidth=".025"/>:
   top[kind]?<image href={top[kind]} width={sx} height={sy} x={-sx/2} y={-sy/2} preserveAspectRatio="none" pointerEvents="none"/>:
   <rect x={-a/2} y={-b/2} width={a} height={b} fill={color}/>}
   <rect width={a+.06} height={b+.06} x={-a/2-.03} y={-b/2-.03} rx=".055" fill="transparent" className={selected===o.id?'selected':''}/>
   </g>
   {entrance&&<g className="planEntranceStatus" data-open={entranceOpen} pointerEvents="none"
    transform={`translate(${-.88*Math.sin(doorAngle)} ${.88*Math.cos(doorAngle)})`}>
    <rect x="-1.13" y="-.15" width="2.26" height=".30" rx=".09"/>
    <text textAnchor="middle" dominantBaseline="central">{entranceLabel(entranceOpen)}</text>
   </g>}
   {labels&&d&&<text className="caption" pointerEvents="none" y={b/2+.22}>{o.name} · {summary(d)}</text>}
  </g>
 }
 const obj=shown.furniture.find(o=>o.id===selected)
 const bubble=useRef<HTMLDivElement>(null)
 useLayoutEffect(()=>{
  if(!obj||!bubble.current||!svg.current)return
  const place=()=>{
   const node=bubble.current,el=svg.current
   if(!node||!el?.parentElement)return
   const rect=el.parentElement.getBoundingClientRect()
   const mat=el.getScreenCTM()!
   const pt=new DOMPoint(obj.x,obj.y).matrixTransform(mat)
   const half=mat.a*(Math.abs(Math.cos(obj.rotation*Math.PI/180))*obj.height+Math.abs(Math.sin(obj.rotation*Math.PI/180))*obj.width)/2
   const up=pt.y-rect.top-half-56
   node.style.top=Math.min(rect.height-60,Math.max(4,up<72?pt.y-rect.top+half+10:up))+'px'
   node.style.left=Math.min(rect.width-146,Math.max(8,pt.x-rect.left-68))+'px'
  }
  place()
  const observer=new ResizeObserver(place);observer.observe(svg.current)
  return ()=>observer.disconnect()
 })
 return <div className="canvas">
 <svg ref={svg} viewBox={box.join(' ')} className={'map '+(draw?'draw':'')} onPointerDown={down} onPointerMove={move}
 onPointerUp={()=>{
  const current=gesture.current
  if(preview)change(preview)
  // Opening the properties sidebar changes the map size, so select after dragging.
  if(edit&&current&&(current.id||selected))select(current.id)
  live(null);setPreview(undefined);gesture.current=undefined
 }}
 onPointerCancel={()=>{gesture.current=undefined;live(null);setPreview(undefined)}} onWheel={e=>zoom(e.deltaY>0?1.12:.89)}
 onContextMenu={e=>{e.preventDefault();setStart(undefined);stop()}}
 onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.getData('text/plain'),at(e))}}>
 <defs><pattern id="grid" width=".5" height=".5" patternUnits="userSpaceOnUse"><path d="M.5 0H0V.5" stroke="#dae2eb" strokeWidth=".009" fill="none"/></pattern>
 <radialGradient id="shine"><stop stopColor="#ffb828" stopOpacity=".62"/><stop offset="1" stopColor="#ffbb33" stopOpacity="0"/></radialGradient></defs>

 <Floor highlight={highlight} walls={shown.walls} decor={decor} measures={measures}/>
  {shown.walls.map((s,i)=><line key={i} data-id={'wall:'+i} x1={s.start[0]} y1={s.start[1]} x2={s.end[0]} y2={s.end[1]} stroke={selected==='wall:'+i?'#3183ff':'#354251'} strokeWidth=".137" strokeLinecap="square"/>)}
 {shown.furniture.slice().sort((a,b)=>+!!a.deviceId-+!!b.deviceId).map(symbol)}
 {draw&&cursor&&<circle cx={cursor[0]} cy={cursor[1]} r=".095" fill="#2768ee" stroke="white" strokeWidth=".03"/>}
 {draw&&start&&cursor&&<><line x1={start[0]} y1={start[1]} x2={cursor[0]} y2={cursor[1]} stroke="#138971" strokeWidth=".085"/>
 <text x={cursor[0]} y={cursor[1]-.2} className="caption">{Math.hypot(cursor[0]-start[0],cursor[1]-start[1]).toFixed(2)} m</text></>}
 </svg>
 {tools&&obj&&!preview&&!draw&&<div ref={bubble} className="bubble">{tools}</div>}
  <div className="zoom"><button title="缩小" onClick={()=>zoom(1.2)}><Minus/></button><b>{Math.round(1200/w)}%</b><button onClick={()=>setBox([-1,-1.77,12,11.4])} title="复位"><Scan/></button><button title="放大" onClick={()=>zoom(.8)}><Plus/></button></div>
 <div className="tip">{draw?'依次点击墙体端点 · Esc 结束':edit?'拖动空白处平移 · 滚轮缩放':'点击设备控制 · 滚轮缩放'}</div></div>
}
