import {B} from './Models'

export function Toilet(){
 return <>
  <B p={[0,.10,.13]} s={[.40,.20,.63]} c="#e3ebea" r={.08}/>
  <B p={[0,.25,.13]} s={[.53,.33,.76]} c="#f6f7f4" r={.13}/>
  <B p={[0,.415,.14]} s={[.57,.065,.79]} c="#e0e9e8" r={.028}/>
  <mesh position={[0,.453,.17]} rotation={[-Math.PI/2,0,0]} scale={[1,1.38,1]}>
   <circleGeometry args={[.192,32]}/><meshStandardMaterial color="#91b7bc"/>
  </mesh>
  <B p={[0,.49,-.39]} s={[.59,.55,.28]} c="#f4f7f2" r={.045}/>
  <B p={[0,.777,-.39]} s={[.63,.045,.31]} c="#e7efeb" r={.02}/>
  <B p={[.15,.806,-.39]} s={[.10,.018,.055]} c="#789299" r={.007}/>
 </>
}

export function Refrigerator({powered=false}:{powered?:boolean}){
 const steel='#d8e0df',trim='#54666a'
 return <>
  <B p={[0,.92,-.033]} s={[.69,1.82,.65]} c="#b3c3c4" r={.022}/>
  <B p={[0,1.20,.312]} s={[.70,1.20,.064]} c={steel} r={.02}/>
  <B p={[0,.328,.312]} s={[.70,.51,.064]} c={steel} r={.02}/>
  <B p={[-.25,1.12,.349]} s={[.036,.32,.020]} c={trim} r={.01}/>
  <B p={[-.25,.44,.349]} s={[.036,.14,.020]} c={trim} r={.01}/>
  <B p={[.114,1.55,.344]} s={[.158,.085,.016]} c="#344b52" r={.006}/>
  <B p={[.114,1.55,.355]} s={[.10,.020,.009]} c={powered?'#64dfce':'#536e72'} lit={powered?.65:0}/>
  <B p={[0,.065,.25]} s={[.60,.074,.12]} c={trim}/>
 </>
}

export function DiningTable(){
 return <>
  <B p={[0,.728,0]} s={[1.15,.056,.72]} c="#b7774c" r={.024}/>
  <B p={[0,.665,0]} s={[1.01,.07,.57]} c="#956140"/>
  {[-.47,.47].flatMap(x=>[-.25,.25].map(z=><B key={x+':'+z} p={[x,.346,z]} s={[.065,.69,.065]} c="#7e543a"/>))}
  <B p={[.16,.771,0]} s={[.39,.025,.22]} c="#738c80" r={.012}/>
 </>
}

export function Wardrobe(){
 return <>
  <B p={[0,1.08,-.02]} s={[1.59,2.09,.55]} c="#9a714f" r={.014}/>
  {[-.52,0,.52].map((x,i)=><group key={x}>
   <B p={[x,1.09,.271]} s={[.51,1.99,.044]} c={i===1?'#dbc1a0':'#c6a27d'}/>
   <B p={[x+.156,1.10,.293]} s={[.025,.22,.014]} c="#675951"/>
  </group>)}
  <B p={[0,.047,.04]} s={[1.47,.08,.46]} c="#7f6350"/>
 </>
}

export function Desk(){
 return <>
  <B p={[0,.742,0]} s={[1.10,.048,.52]} c="#c79a70" r={.019}/>
  <B p={[.355,.375,0]} s={[.35,.68,.48]} c="#9e795e"/>
  {[.25,.435,.616].map(y=><group key={y}>
   <B p={[.355,y,.242]} s={[.333,.158,.025]} c="#e1c6a8"/>
   <B p={[.355,y,.255]} s={[.095,.024,.010]} c="#695b50"/>
  </group>)}
  {[-.206,.206].map(z=><B key={z} p={[-.487,.355,z]} s={[.058,.71,.058]} c="#776252"/>)}
  <B p={[-.18,.777,-.048]} s={[.31,.022,.22]} c="#5b7f87" r={.01}/>
 </>
}

export function ShoeCabinet(){
 return <>
  <B p={[0,.52,-.018]} s={[.88,.91,.283]} c="#a7896e"/>
  <B p={[0,1.009,0]} s={[.90,.045,.32]} c="#c6a68b" r={.015}/>
  {[.405,.76].map(y=><group key={y}>
   <B p={[0,y,.142]} s={[.845,.335,.027]} c="#e3d6bf"/>
   <B p={[0,y+.084,.154]} s={[.13,.023,.012]} c="#685b4d"/>
  </group>)}
  {[-.36,.36].flatMap(x=>[-.09,.09].map(z=><B key={x+':'+z} p={[x,.05,z]} s={[.05,.1,.05]} c="#6f5c4d"/>))}
 </>
}
export function Humidifier({powered=false}:{powered?:boolean}){
 return <>
  <mesh position={[0,.205,0]} castShadow receiveShadow>
   <cylinderGeometry args={[.129,.14,.41,40]}/>
   <meshStandardMaterial color="#e4f3ef" roughness={.38}/>
  </mesh>
  <mesh position={[0,.29,0]} castShadow receiveShadow>
   <cylinderGeometry args={[.131,.134,.20,40]}/>
   <meshStandardMaterial color="#83c4bd" roughness={.36}/>
  </mesh>
  <mesh position={[0,.419,0]} castShadow>
   <cylinderGeometry args={[.130,.130,.030,40]}/>
   <meshStandardMaterial color="#f3f7f2"/>
  </mesh>
  <mesh position={[0,.436,-.019]} rotation={[-Math.PI/2,0,0]}>
   <circleGeometry args={[.039,24]}/>
   <meshStandardMaterial color="#427e7c"/>
  </mesh>
  <B p={[0,.12,.131]} s={[.058,.019,.008]} c={powered?'#51ead6':'#829593'} lit={powered?.65:0}/>
 </>
}

export function Dehumidifier({powered=false}:{powered?:boolean}){
 return <>
  <B p={[0,.292,0]} s={[.40,.57,.30]} c="#dce5ec" r={.035}/>
  <B p={[0,.56,-.025]} s={[.34,.035,.16]} c="#8eacbd" r={.014}/>
  {[-.078,-.047,-.016,.015].map(z=><B key={z} p={[0,.581,z]} s={[.295,.008,.010]} c="#4a6a80"/>)}
  <B p={[0,.438,.141]} s={[.282,.103,.017]} c="#516e84" r={.008}/>
  {Array.from({length:5},(_,i)=><B key={i} p={[0,.40+i*.019,.148]} s={[.256,.007,.004]} c="#91aebf"/>)}
  <B p={[0,.174,.143]} s={[.317,.19,.012]} c="#9fbfd2" r={.006}/>
  <B p={[.129,.523,.147]} s={[.054,.019,.006]} c={powered?'#65e4bc':'#6e8898'} lit={powered?.65:0}/>
 </>
}
