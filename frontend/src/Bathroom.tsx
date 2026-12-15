import {B} from './Models'

const white='#f0f4f5',steel='#8295a3',dark='#344758',oak='#ba8b60'
export function Bathroom({kind,powered,brightness,colorTemp}:{kind:string,powered:boolean,brightness:number,colorTemp:number}){
 const led=powered?'#32dabc':dark
 if(kind==='shower-stall')return <>
  <B p={[0,.05,0]} s={[.95,.1,.95]} c={white} r={.035}/>
  <B p={[0,.105,0]} s={[.86,.015,.86]} c="#b4d6df"/>
  <B p={[-.31,.12,-.31]} s={[.1,.012,.1]} c={steel}/>
  {[-.455,.455].map(x=><group key={x}>
   {[-.455,.455].map(z=><B key={z} p={[x,1.05,z]} s={[.035,1.98,.035]} c={dark}/>)}
   <B p={[x,2.02,0]} s={[.04,.04,.95]} c={dark}/>
   <B p={[0,2.02,x]} s={[.95,.04,.04]} c={dark}/>
   <mesh position={[x,1.05,0]}><boxGeometry args={[.012,1.9,.9]}/><meshStandardMaterial color="#8ecbdd" transparent opacity={.28} depthWrite={false}/></mesh>
  </group>)}
  <mesh position={[-.22,1.05,.45]}><boxGeometry args={[.44,1.9,.012]}/><meshStandardMaterial color="#8ecbdd" transparent opacity={.32} depthWrite={false}/></mesh>
  <B p={[-.055,1.05,.47]} s={[.026,.34,.026]} c={dark}/>
 </>
 if(kind==='shower')return <>
  <B p={[0,1.5,-.18]} s={[.035,1.2,.04]} c={steel}/>
  <B p={[0,2.09,-.05]} s={[.036,.04,.3]} c={steel}/>
  <B p={[0,2.05,.074]} s={[.31,.05,.27]} c={dark} r={.02}/>
  <B p={[0,.94,-.15]} s={[.32,.085,.12]} c={steel} r={.025}/>
  <B p={[.1,1.49,-.14]} s={[.05,.3,.045]} c={dark} a={[0,0,-.24]}/>
  <B p={[.14,1.65,-.14]} s={[.12,.15,.06]} c={steel} r={.025}/>
 </>
 if(kind==='bath-cabinet')return <>
  <B p={[0,.82,-.02]} s={[.56,1.6,.34]} c={oak}/>
  {[.39,1.24].map(y=><group key={y}>
   <B p={[0,y,.16]} s={[.53,.69,.04]} c={white}/>
   <B p={[.18,y,.185]} s={[.025,.16,.01]} c={dark}/>
  </group>)}
  <B p={[0,.815,.157]} s={[.46,.09,.04]} c="#8abebd"/>
 </>
 if(kind==='hamper')return <>
  <B p={[0,.27,0]} s={[.45,.54,.34]} c="#af7950" r={.055}/>
  {Array.from({length:9},(_,i)=><B key={i} p={[0,.05+i*.054,0]} s={[.46,.024,.35]} c="#d5ad7b" r={.011}/>)}
  <B p={[0,.53,0]} s={[.46,.08,.35]} c="#fff0dc" r={.033}/>
  <B p={[0,.57,0]} s={[.39,.012,.28]} c="#745345"/>
 </>
 if(kind==='bath-mat')return <>
  <B p={[0,.012,0]} s={[.75,.023,.48]} c="#508d96" r={.01}/>
  {Array.from({length:11},(_,i)=><B key={i} p={[(i-5)*.062,.025,0]} s={[.038,.012,.42]} c="#85b9ba"/>)}
 </>
 if(kind==='paper-holder')return <>
  <B p={[0,.68,-.06]} s={[.22,.16,.03]} c={steel}/>
  <mesh position={[0,.68,.01]} rotation={[0,0,Math.PI/2]}><cylinderGeometry args={[.064,.064,.16,24]}/><meshStandardMaterial color={white}/></mesh>
  <B p={[0,.62,.072]} s={[.15,.14,.006]} c={white}/>
  <B p={[0,.77,0]} s={[.22,.02,.15]} c={dark}/>
 </>
 if(kind==='water-heater')return <>
  <B p={[0,1.96,-.01]} s={[.84,.44,.42]} c={white} r={.17}/>
  <B p={[0,1.94,.2]} s={[.28,.11,.04]} c={dark} r={.018}/>
  <B p={[0,1.94,.223]} s={[.15,.036,.01]} c={powered?'#51ebd1':'#7390a3'}/>
  {[-.12,.12].map(x=><B key={x} p={[x,1.69,0]} s={[.04,.16,.04]} c={x<0?'#4388c1':'#c76b56'}/>)}
 </>
 if(kind==='bath-heater')return <>
  <B p={[0,2.33,0]} s={[.6,.1,.3]} c={white} r={.02}/>
  {[-1,1].map(side=><group key={side} position={[0,2.33+side*.05,0]}>
   <B p={[-.12,0,0]} s={[.3,.012,.24]} c={powered?'#ffa556':'#c6d2d7'} lit={powered?.5:0}/>
   {Array.from({length:6},(_,i)=><B key={i} p={[.07+i*.037,0,0]} s={[.019,.013,.22]} c={dark}/>)}
  </group>)}
 </>
 if(kind==='exhaust')return <>
  <B p={[0,1.99,-.02]} s={[.32,.32,.1]} c={white} r={.025}/>
  {Array.from({length:7},(_,i)=><B key={i} p={[0,1.9+i*.032,.04]} s={[.26,.016,.04]} c={steel}/>)}
  <B p={[0,1.86,.055]} s={[.09,.014,.02]} c={led}/>
 </>
 if(kind==='towel-warmer')return <>
  {[-.28,.28].map(x=><B key={x} p={[x,1.06,-.05]} s={[.04,.68,.05]} c={dark}/>)}
  {Array.from({length:8},(_,i)=><B key={i} p={[0,.78+i*.08,-.05]} s={[.56,.025,.03]} c={steel}/>)}
  <B p={[-.08,1.11,.01]} s={[.29,.35,.09]} c="#88bdba" r={.035}/>
  <B p={[-.08,.99,.06]} s={[.29,.025,.01]} c={white}/>
  <B p={[.28,1.29,-.02]} s={[.036,.06,.02]} c={led}/>
 </>
 if(kind==='smart-toilet')return <>
  <B p={[0,.18,-.06]} s={[.38,.36,.59]} c={white} r={.1}/>
  <B p={[0,.33,0]} s={[.51,.23,.76]} c={white} r={.11}/>
  <B p={[0,.46,0]} s={[.49,.04,.72]} c="#95adb5" r={.018}/>
  <B p={[0,.49,0]} s={[.5,.07,.74]} c={white} r={.03}/>
  <B p={[0,.53,-.27]} s={[.25,.014,.048]} c={led}/>
 </>
 if(kind==='mirror-light')return <>
  <B p={[0,1.89,-.04]} s={[.34,.1,.04]} c={dark}/>
  <B p={[0,1.89,.018]} s={[.76,.066,.08]} r={.03} c={powered?(colorTemp>4500?'#e2f4ff':'#ffda94'):'#d0dbe1'} lit={powered?brightness/100:0}/>
 </>
 return null
}
