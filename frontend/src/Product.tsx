import {Bathroom} from './Bathroom'
import {bathroomIcons} from './pics'
import {B,ObjectModel} from './Models'
import {Dehumidifier,Desk,DiningTable,Humidifier,Refrigerator,ShoeCabinet,Toilet,Wardrobe} from './Furnishings'
export function Product({kind,state={}}:{kind:string,state?:Record<string,string|number|boolean>}){
 const light=state.power===true?'#46d8be':'#506375'
 if(kind==='rug')return <>
  <B p={[0,.014,0]} s={[2.2,.022,1.5]} c="#bd7656"/>
  <B p={[0,.027,0]} s={[2.08,.006,1.38]} c="#fae4be"/>
  <B p={[0,.032,0]} s={[2.02,.006,1.32]} c="#cc916e"/>
  {[-.63,0,.63].map(x=><B key={x} p={[x,.038,0]} s={[.4,.008,.4]} a={[0,.785,0]} c="#f8dfb5"/>)}
 </>
 if(kind==='bench')return <>
  {[-.39,.39].map(x=><B key={x} p={[x,.2,0]} s={[.065,.4,.34]} c="#996443"/>)}
  <B p={[0,.11,0]} s={[.8,.035,.33]} c="#cb9766"/>
  <B p={[0,.43,0]} s={[.92,.11,.4]} r={.04} c="#80a697"/>
 </>
 if(kind==='nightstand')return <>
  <B p={[0,.26,0]} s={[.48,.52,.4]} c="#996443" r={.016}/>
  {[.17,.39].map(y=><group key={y}><B p={[0,y,.2]} s={[.44,.2,.025]} c="#dfb685"/><B p={[0,y,.218]} s={[.12,.02,.02]} c="#513a2f"/></group>)}
  <B p={[-.085,.54,.01]} s={[.19,.035,.26]} a={[0,.18,0]} c="#5d847e"/>
 </>
 if(kind==='bookcase')return <>
  <B p={[0,.92,-.15]} s={[1.1,1.84,.04]} c="#916344"/>
  {[-.53,.53].map(x=><B key={x} p={[x,.92,0]} s={[.04,1.84,.34]} c="#bf8d61"/>)}
  {[0,1,2,3,4,5].map(i=><group key={i} position={[0,.02+i*.36,0]}>
   <B p={[0,0,0]} s={[1.04,.04,.34]} c="#e2b88b"/>
   {i<5&&['#618e93','#eec680','#b06454','#84977b','#e4d5b8'].map((color,j)=><B key={j} p={[(i%2?.12:-.43)+j*.09,.16,0]} s={[.08,.28,.25]} c={color}/>)}
  </group>)}
 </>
 if(kind==='washer')return <>
  <B p={[0,.425,-.02]} s={[.6,.85,.58]} c="#e4e9ef" r={.026}/>
  <B p={[0,.76,.277]} s={[.56,.1,.02]} c="#364451"/>
  <B p={[.17,.76,.29]} s={[.12,.04,.01]} c={light}/>
  <mesh position={[0,.38,.28]} rotation={[Math.PI/2,0,0]}><cylinderGeometry args={[.218,.218,.055,36]}/><meshStandardMaterial color="#344451"/></mesh>
  <mesh position={[0,.38,.31]} rotation={[Math.PI/2,0,0]}><cylinderGeometry args={[.165,.165,.01,36]}/><meshStandardMaterial color="#7894a7"/></mesh>
 </>
 if(kind==='purifier')return <>
  <B p={[0,.34,0]} s={[.36,.68,.36]} r={.052} c="#eff5f5"/>
  <B p={[0,.68,0]} s={[.29,.02,.29]} c="#435363" r={.009}/>
  {Array.from({length:8},(_,i)=><B key={i} p={[0,.695,i*.033-.115]} s={[.26,.01,.014]} c="#afbec3"/>)}
  <B p={[0,.51,.182]} s={[.16,.02,.01]} c={light}/>
 </>
 if(kind==='smart-tv')return <>
  <B p={[0,.03,0]} s={[.62,.06,.32]} c="#35404a"/>
  <B p={[0,.12,0]} s={[.15,.16,.09]} c="#35404a"/>
  <B p={[0,.56,0]} s={[1.4,.8,.07]} c="#1c2932"/>
  <B p={[0,.56,.04]} s={[1.36,.76,.012]} c={state.power?'#60b5d6':'#344452'}/>
 </>
 if(kind==='floor-lamp')return <>
  <B p={[0,.03,0]} s={[.32,.06,.32]} c="#564439" r={.024}/>
  <B p={[0,.75,0]} s={[.035,1.5,.035]} c="#ae8055"/>
  <B p={[0,1.44,0]} s={[.4,.33,.4]} r={.045} c={Number(state.colorTemp)>4500?'#e5f0ff':'#ffe1a4'} lit={state.power?Number(state.brightness)/100:0}/>
 </>
 if(kind==='toilet')return <Toilet/>
 if(kind==='humidifier')return <Humidifier powered={state.power===true}/>
 if(kind==='dehumidifier')return <Dehumidifier powered={state.power===true}/>
 if(kind==='fridge')return <Refrigerator powered={state.power===true}/>
 if(kind==='dining-table')return <DiningTable/>
 if(kind==='wardrobe')return <Wardrobe/>
 if(kind==='desk')return <Desk/>
 if(kind==='shoe-cabinet')return <ShoeCabinet/>
 if(kind==='window')return <>
  <B p={[0,1.52,0]} s={[1.32,1.04,.136]} c="#aed9fb"/>
  {[-.675,0,.675].map(x=><B key={x} p={[x,1.52,0]} s={[.05,1.14,.14]} c="#64798b"/>)}
  {[.97,2.07].map(y=><B key={y} p={[0,y,0]} s={[1.4,.04,.14]} c="#64798b"/>)}
 </>
 if(kind==='door')return <>
  {[-.425,.425].map(x=><B key={x} p={[x,1.04,0]} s={[.05,2.08,.14]} c="#805934"/>)}
  <B p={[0,2.055,0]} s={[.85,.05,.14]} c="#805934"/>
  <group position={[-.405,0,0]} rotation={[0,state.open?-Math.PI/2:0,0]}>
   <B p={[.405,1,0]} s={[.81,2,.136]} c="#cb9968"/>
   {[-.055,.055].map(z=><B key={z} p={[.685,1,z]} s={[.08,.03,.03]} c="#705638"/>)}
  </group>
 </>
if(kind==='counter')return <>
 <B p={[0,.405,0]} s={[2.36,.81,.59]} c="#aa8059"/>
 <B p={[0,.85,0]} s={[2.4,.07,.63]} c="#f9f6ee" r={.028}/>
 {[-.89,-.3,.3,.89].map(x=><B key={x} p={[x,.46,.3]} s={[.574,.68,.03]} c="#debb94"/>)}
 <B p={[-.63,.902,0]} s={[.71,.035,.47]} c="#303442" r={.012}/>
 {[-.8,-.465].map(x=><mesh key={x} position={[x,.923,0]} rotation={[-Math.PI/2,0,0]}><ringGeometry args={[.121,.131,32]}/><meshStandardMaterial color="#888c92"/></mesh>)}
 <B p={[.69,.902,0]} s={[.66,.05,.44]} c="#bec2c5" r={.024}/><B p={[.69,.933,0]} s={[.58,.02,.35]} c="#858e93"/>
 <B p={[.69,1,-.23]} s={[.05,.24,.05]} c="#8d999c"/><B p={[.69,1.12,-.13]} s={[.05,.05,.24]} c="#a9afb4"/></>
 if(kind==='tub')return <>
 <B p={[0,.29,0]} s={[1.7,.58,.8]} c="#f3f5f6" r={.18}/>
 <B p={[0,.54,0]} s={[1.51,.14,.65]} c="#c1d3d6" r={.069}/>
 <B p={[0,.56,0]} s={[1.4,.12,.57]} c="#e1f4f3" r={.058}/>
 <B p={[.64,.665,0]} s={[.28,.07,.068]} c="#9aabad" r={.026}/></>
 if(kind==='vanity')return <>
 <B p={[0,.46,0]} s={[.95,.79,.52]} c="#b68a63"/>
 <B p={[0,.88,0]} s={[.98,.08,.54]} c="#faf9f8" r={.035}/>
 <B p={[0,.926,0]} s={[.68,.07,.36]} c="#cfdadb" r={.033}/>
 <B p={[0,1.02,-.15]} s={[.063,.08,.21]} c="#929da5"/></>

 if(kind==='bed')return <>
 <B p={[0,.24,0]} s={[1.8,.44,2]} r={.055} c="#85654d"/>
 <B p={[0,.55,-.94]} s={[1.8,1.05,.12]} r={.05} c="#b3987b"/>
 <B p={[0,.49,0]} s={[1.76,.23,1.89]} r={.08} c="#fffcf1"/>
 {[-.428,.428].map(x=><B key={x} p={[x,.69,-.61]} s={[.78,.2,.48]} r={.094} a={[-.14,0,0]} c="#fcf8ee"/>)}
 <B p={[0,.603,.346]} s={[1.79,.15,1.28]} r={.07} c="#9ab0c0"/>
 <B p={[0,.69,-.178]} s={[1.8,.12,.25]} r={.052} c="#eff1e9"/>
 <B p={[0,.69,.66]} s={[1.8,.06,.31]} c="#536e84" r={.023}/></>
 if(kind==='tv')return <><B p={[0,.26,0]} s={[.5,.42,2]} c="#ae7851" r={.025}/><B p={[0,1,0]} s={[.08,1,1.68]} c="#26333d"/><B p={[.045,1,0]} s={[.01,.91,1.59]} c="#445362"/></>
 if(kind==='curtain')return <>{[-1,1].map(m=>{const span=.9*(1-Number(state.opening??52)*.009);return <group key={m}>{Array.from({length:8},(_,i)=><B key={i} p={[m*(.9-span*(i+.5)/8),1.28,i%2*.034]} s={[span/8+.008,2.55,.09]} c={i%2?'#cbb9ab':'#ad998c'}/>)}</group>})}<B p={[0,2.58,0]} s={[1.8,.05,.05]} c="#715a4c"/></>
 if(kind==='sensor')return <><B p={[0,.6,0]} s={[.36,.36,.14]} r={.055} c="#eee"/><B p={[0,.62,.078]} s={[.24,.12,.02]} c="#587570"/></>
 if(kind==='seat')return <group scale={[.6,.78,.57]}><Product kind="chair"/></group>
 if(bathroomIcons.has(kind))return <Bathroom kind={kind} powered={state.power===true} brightness={Number(state.brightness??80)} colorTemp={Number(state.colorTemp??3600)}/>
 return <ObjectModel id={kind==='lamp'?'light':kind} dev={{light:{on:!!state.power,value:Number(state.brightness??80)},ac:{on:!!state.power}}}/>
}
