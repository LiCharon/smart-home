import type {Wall} from './model'
import {regions} from './geometry'
import {useMemo} from 'react'
const repeat=(n:number,fn:(i:number)=>React.ReactNode)=>Array.from({length:n},(_,i)=>fn(i))
const grain=repeat(150,i=>{
 const x=3*(Math.sin(87*i)+1)/2,y=(i*.7291)%1.8
 return <path key={i} d={'M'+x+' '+y+'q.3 '+(.012*Math.sin(i))+' .79 0'} fill="none" stroke={i%2?'#986638':'white'} opacity=".19" strokeWidth={i%4===1?.009:.005}/>
})
export function Floor({decor,measures,walls,highlight}:{highlight?:number;decor:boolean,measures:boolean,walls:Wall[]}){
 const faces=useMemo(()=>regions(walls),[walls])
 return <g pointerEvents="none">
 <defs>
 <pattern id="wood" width="3" height="1.8" patternUnits="userSpaceOnUse">
 {repeat(10,i=><g key={i}><rect x="0" y={i*.18} width="3" height=".18" fill={['#e7ceb1','#e1c5a4','#e6ccac','#ebd3b7','#e8d1b3','#e3c9ab'][i%6]} stroke="#c29f78" strokeWidth=".007"/>
 <path d={'M'+((i*.81)%3)+' '+i*.18+'v.18'} stroke="#ad8869" strokeWidth=".009"/></g>)}{grain}</pattern>
 <pattern id="tile" width=".55" height=".55" patternUnits="userSpaceOnUse"><rect width=".55" height=".55" fill="#d9dbd6" stroke="#fafafa" strokeWidth=".022"/><path d="M0 .31L.22 .23 .33 .12 .55 .08" fill="none" stroke="#fff" opacity=".3" strokeWidth=".01"/></pattern>
 <pattern id="rug" width=".08" height=".08" patternUnits="userSpaceOnUse"><rect width=".08" height=".08" fill="#f6f0e5"/><path d="M0 .04H.08 M.04 0V.08" stroke="#cfbda4" strokeWidth=".012"/></pattern>
 <radialGradient id="light"><stop stopColor="#fff9a8"/><stop offset="1" stopColor="#ffd06b" stopOpacity="0"/></radialGradient>
 </defs>

 {faces.map(({points,holes},i)=><path key={i} fillRule="evenodd" d={[points,...holes].map(r=>'M'+r.join(' ')+'Z').join(' ')} fill={highlight===i?'#acd0ff':decor?'url(#wood)':'white'} />)}
 {measures&&walls.map(({start:[x,y],end:[a,b]},i)=>{
  const length=Math.hypot(a-x,b-y)
  if(length<.5)return null
  let angle=Math.atan2(b-y,a-x)*180/Math.PI
  if(angle>90)angle-=180
  if(angle< -90)angle+=180
  return <text key={i} className="dimension" transform={'translate('+(x+a)/2+' '+(y+b)/2+') rotate('+angle+')'} y={y===b&&y>0?.31:-.17}>{length.toFixed(2)} m</text>
 })}
 </g>
}
