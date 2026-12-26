import {useState,type FormEvent} from 'react'
import {api,report,type Config,type Room} from './model'
import './admin.css'

export function Configuration({cfg,rooms,reload}:{cfg:Config,rooms:Room[],reload:()=>Promise<void>}){
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 async function save(e:FormEvent<HTMLFormElement>,path:string,read:(data:FormData)=>unknown){
  e.preventDefault()
  if(busy)return
  const data=new FormData(e.currentTarget)
  setBusy(true)
  setNotice('')
  try{
   await api(path,'PUT',read(data))
   await reload()
   setNotice('配置已保存')
  }catch(error){report(error)}
  finally{setBusy(false)}
 }
 return <main className="adminPage">
  <h1>家庭配置</h1>
  {notice&&<p role="status">{notice}</p>}
  <section>
   <h2>物品模板</h2>
   <p>尺寸用于之后布放的物品。</p>
   {cfg.furniture.map(t=><form key={t.id} aria-label={t.name+'模板'} onSubmit={e=>save(e,'furniture-types/'+t.id,data=>({
    name:String(data.get('name')).trim(),width:Number(data.get('width')),height:Number(data.get('height'))
   }))}>
    <label>模板名称<input name="name" defaultValue={t.name} required maxLength={60}/></label>
    <label>宽度 (m)<input name="width" type="number" min="0.01" max="50" step="any" defaultValue={t.width} required/></label>
    <label>进深 (m)<input name="height" type="number" min="0.01" max="50" step="any" defaultValue={t.height} required/></label>
    <button disabled={busy}>保存模板</button>
   </form>)}
  </section>
  <section>
   <h2>预设场景</h2>
   {Object.entries(cfg.scenes).filter(([,s])=>!s.steps).map(([key,scene])=><article key={key}>
    <h3>{scene.name}</h3>
    <form aria-label={scene.name+'场景配置'} onSubmit={e=>save(e,'scenes/'+key,data=>({
     name:String(data.get('name')).trim(),room:data.get('room')||null,
     brightness:Number(data.get('brightness')??1),opening:Number(data.get('opening')),
     ...(data.has('colorTemp')?{colorTemp:Number(data.get('colorTemp'))}:{}),
     delayMs:Number(data.get('delayMs')),continueOnError:data.get('continueOnError')==='on'
    }))}>
     <label>场景名称<input name="name" defaultValue={scene.name} required maxLength={60}/></label>
     <label>{key==='sleep'?'休息房间':'执行房间'}<select name="room" disabled={key==='away'} defaultValue={key==='away'?'':scene.room??''}>
      <option value="">全屋</option>
      {scene.room&&!rooms.some(r=>r.name===scene.room)&&<option>{scene.room}</option>}
      {rooms.map(r=><option key={r.id}>{r.name}</option>)}
     </select></label>
     {key!=='away'&&<>
      <label>灯光亮度 (%)<input name="brightness" type="number" min="1" max="100" defaultValue={scene.brightness??1} required/></label>
      <label>灯光色温 (K)<input name="colorTemp" type="number" min="2700" max="6500" defaultValue={scene.colorTemp??4200} required/></label>
     </>}
     <label>窗帘开度 (%)<input name="opening" type="number" min="0" max="100" defaultValue={scene.opening} required/></label>
     <label>动作间隔 (ms)<input name="delayMs" type="number" min="0" max="10000" defaultValue={scene.delayMs} required/></label>
     <label className="check"><input name="continueOnError" type="checkbox" defaultChecked={scene.continueOnError}/>失败时继续</label>
     <button disabled={busy}>保存场景</button>
    </form>
   </article>)}
  </section>
 </main>
}
