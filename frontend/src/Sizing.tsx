import {useState,useRef,useEffect} from 'react'
const storage='qiju-studio-panels-v1'
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n))
const size=()=>({w:window.innerWidth,h:window.innerHeight})
type Kind='library'|'preview'|'split'
type Settings={library?:number,preview?:[number,number],split?:number}
function load():Settings{
 try{return JSON.parse(localStorage.getItem(storage)||'{}')||{}}catch{return {}}
}
export function useSizing(visible:boolean){
 const [{w,h},resize]=useState(size)
 const [value,set]=useState(load)
 type Start={library:number,split:number,miniW:number,miniH:number}
 const drag=useRef<(Start & {x:number,y:number})|null>(null)
 useEffect(()=>{
  const refresh=()=>resize(size())
  window.addEventListener('resize',refresh)
  return ()=>window.removeEventListener('resize',refresh)
 },[])
 useEffect(()=>{
  try{localStorage.setItem(storage,JSON.stringify(value))}catch{/* Private browsing may not persist panel preferences. */}
 },[value])
 const library=clamp(value.library??(w<=1150?218:w*.19),210,Math.min(420,w*.31))
 const area=w-(visible?library:0)-(w<=1150?62:76)
 const miniW=clamp(value.preview?.[0]??(w<=1150?180:w*.18),170,Math.min(area*.43,560))
 const miniH=clamp(value.preview?.[1]??(w<=1150?160:w*.16),150,Math.min(h-255,520))
 const min=Math.min(.45,Math.max(.28,350/area))
 const split=clamp(value.split??.5,min,1-min)
 const style={'--lib':library+'px','--split':split*100+'%','--miniW':miniW+'px','--miniH':miniH+'px','--reserved':miniW+20+'px'}
 function adjust(kind:Kind,dx:number,dy:number,start:Start){
  const next:number|[number,number]=kind==='library'?clamp(start.library+dx,210,Math.min(420,w*.31)):
   kind==='split'?clamp(start.split+dx/area,min,1-min):
   [clamp(start.miniW-dx,170,Math.min(area*.43,560)),clamp(start.miniH+dy,150,Math.min(h-255,520))]
  set(prev=>({...prev,[kind]:next}))
 }
 function grip(kind:Kind){
  const name={library:'侧栏宽度',split:'分屏比例',preview:'三维小窗大小'}[kind]
  const now={library,split,miniW,miniH}
  return <button className={'grip '+kind+'Grip'} aria-label={'调整'+name}
   title={'拖动调整'+name+' · 双击复位 · 方向键微调'}
   onDoubleClick={()=>set(prev=>({...prev,[kind]:undefined}))}
   onKeyDown={e=>{
    if(e.key==='Enter'||e.key==='Home'){e.preventDefault();set(prev=>({...prev,[kind]:undefined}));return}
    if(!e.key.startsWith('Arrow'))return
    e.preventDefault()
    const step=e.shiftKey?32:8
    adjust(kind,e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0,now)
   }}
   onPointerDown={e=>{
    if(e.button!==0)return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current={...now,x:e.clientX,y:e.clientY}
   }}
   onPointerMove={e=>{
    const from=drag.current
    if(!from||!e.currentTarget.hasPointerCapture(e.pointerId))return
    adjust(kind,e.clientX-from.x,e.clientY-from.y,from)
   }}
   onLostPointerCapture={()=>{drag.current=null}}
  ><span/></button>
 }
 return {style,grip}
}
