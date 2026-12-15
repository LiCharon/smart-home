import {RoundedBox} from '@react-three/drei'
const wood='#b58050', cream='#fff4dc', ink='#263942', brass='#ca904b'
type Vec=[number,number,number]
export function B({p,s,c=cream,r=0,a=[0,0,0],lit=0}:{p:Vec;s:Vec;c?:string;r?:number;a?:Vec;lit?:number}){
 const m=<meshStandardMaterial color={c} roughness={.83} emissive={c} emissiveIntensity={lit}/>
 return r?<RoundedBox position={p} args={s} radius={r} smoothness={2} rotation={a} castShadow receiveShadow>{m}</RoundedBox>:<mesh position={p} rotation={a} castShadow receiveShadow><boxGeometry args={s}/>{m}</mesh>
}
function Pot({p,r,h,c,t=r,lit=0}:{p:Vec;r:number;h:number;c:string;t?:number;lit?:number}){
 return <mesh position={p} castShadow receiveShadow><cylinderGeometry args={[r,t,h,40]}/><meshStandardMaterial color={c} emissive={c} emissiveIntensity={lit}/></mesh>
}
export function ObjectModel({id,dev}:{id:string;dev:{light:{on:boolean;value:number};ac:{on:boolean}}}){
 if(id==='light')return <>
  <Pot p={[0,2.72,0]} r={.015} h={.65} c={ink}/><Pot p={[0,2.42,0]} r={.093} h={.16} c={brass}/>
  <Pot p={[0,2.27,0]} r={.145} t={.4} h={.225} c="#b96526" lit={dev.light.on ? .45 : 0}/>
  <Pot p={[0,2.14,0]} r={.37} h={.053} c="#ffda86" lit={dev.light.on?4:0}/>
  <pointLight position={[0,2,0]} color="#ffce85" intensity={dev.light.on?dev.light.value*.18:0} distance={6} decay={2}/>
 </>
 if(id==='ac')return <>
  <B p={[0,2.36,0]} s={[1.34,.41,.34]} c="#fafaf6" r={.07}/>
  <B p={[0,2.26,.173]} s={[1.16,.069,.015]} c={dev.ac.on?'#377480':'#879995'}/>
  <B p={[.45,2.42,.175]} s={[.08,.024,.014]} c={dev.ac.on?'#12ccbd':'#586874'} lit={dev.ac.on?2:0}/>
 </>
 if(id==='plant')return <>
  <Pot p={[0,.25,0]} r={.275} t={.19} h={.48} c="#ae6143"/>
  <Pot p={[0,.49,0]} r={.25} h={.015} c="#473626"/>
  {Array.from({length:14},(_,i)=><group key={i} rotation={[0,i*2.4,0]}><mesh position={[.19,.73+(i%4)*.15,0]} scale={[.12,.38,.07]} rotation={[.22,0,-.52-(i%3)*.19]} castShadow><sphereGeometry args={[1,12,10]}/><meshStandardMaterial color={['#286250','#749455','#478263'][i%3]}/></mesh></group>)}
 </>
 if(id==='table')return <>
  <B p={[0,.46,0]} s={[1.42,.105,.76]} r={.05} c="#a96232"/>
  {[-.5,.5].map(x=><B key={x} p={[x,.23,0]} s={[.095,.38,.54]} c="#754220"/>)}
  <B p={[-.25,.545,0]} s={[.46,.055,.32]} c={cream} a={[0,.16,0]}/>
  <B p={[-.25,.59,0]} s={[.39,.04,.32]} c="#456562"/>
  <Pot p={[.38,.6,0]} r={.086} h={.18} c="#fff5d4"/>
 </>
 const sofa=id==='sofa',w=sofa?2.68:.9,c=sofa?'#317875':'#c37644'
 return <group rotation={[0,0,0]}>
 {[-1,1].map(i=><group key={i}><B p={[i*(w/2-.1),.49,0]} s={[.2,.52,.98]} r={.08} c={c}/>
 {[-.32,.32].map(z=><Pot key={z} p={[i*(w/2-.15),.15,z]} r={.049} h={.22} c={wood}/>)}</group>)}
 <B p={[0,.31,0]} s={[w-.15,.24,.96]} c={c} r={.08}/>
 {(sofa?[-.755,0,.755]:[0]).map(x=><group key={x}>
 <B p={[x,.47,.065]} s={[sofa?.75:.64,.21,.76]} c={sofa?'#57a09a':'#dc965e'} r={.08}/>
 <B p={[x,.74,-.35]} s={[sofa?.75:.66,.7,.28]} c={c} a={[-.13,0,0]} r={.11}/></group>)}
 {sofa&&[-.88,.88].map(x=><B key={x} p={[x,.77,-.09]} s={[.415,.43,.174]} r={.08} a={[-.32,0,x*.25]} c={x>0?cream:'#ef9c49'}/>)}
 </group>
}
