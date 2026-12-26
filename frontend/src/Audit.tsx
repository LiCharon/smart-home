import {useEffect,useState} from 'react'
import {api,label,roleNames,report,type Role,type Member} from './model'

export type Entry={id:number,time:number,username:string,role:Role|'system'|null,category:string,action:string,target:string,
 method:string,path:string,status:number|null,result:string,detail:string,run_id:string|null}
const results={...label,denied:'权限不足',accepted:'已受理'} as Record<string,string>
export function AuditTable({entries,open}:{entries:Entry[],open?:(id:string)=>void}){
 return !entries.length?<p>暂无操作记录。</p>:<div className="auditTable"><table>
  <thead><tr><th>时间</th><th>操作者</th><th>操作与对象</th><th>结果</th></tr></thead>
  <tbody>{entries.map(e=><tr key={e.id}>
   <td>{new Date(e.time*1000).toLocaleString()}</td>
   <td>{e.username}<br/><small>{e.role==='system'?(e.username==='未登录'?'未认证':'系统'):e.role?roleNames[e.role]:'历史账号'}</small></td>
   <td><details><summary>{e.action||e.method+' '+e.path} {e.target}</summary>
    <p>{e.category} · {e.method} {e.path} {e.status||''}</p>
    {e.detail&&<p>{e.detail}</p>}
    {e.run_id&&open&&<button onClick={()=>open(e.run_id!)}>查看逐步回执</button>}
   </details></td>
   <td><strong className={'audit-'+e.result}>{results[e.result]||e.result}</strong></td>
  </tr>)}</tbody>
 </table></div>
}

export function Audit({admin,open}:{admin:boolean,open:(id:string)=>void}){
 const [accounts,setAccounts]=useState<Member[]>([])
 const [entries,set]=useState<Entry[]>([])
 const [query,filter]=useState('')
 const [cursors,page]=useState<number[]>([])
 const [revision,refresh]=useState(0)
 const [loading,wait]=useState(true)
 useEffect(()=>{if(admin)api<Member[]>('members').then(setAccounts).catch(report)},[admin])
 useEffect(()=>{
  let active=true,timer=0
  const params=new URLSearchParams(query)
  if(cursors.length)params.set('before',String(cursors[cursors.length-1]))
  async function load(){
   try{
    const data=await api<Entry[]>((admin?'audit':'my-audit')+'?'+params)
    if(active){
     set(data)
     if(data.some(e=>e.result==='pending'))timer=window.setTimeout(load,1200)
    }
   }catch(e){if(active)report(e)}finally{if(active)wait(false)}
  }
  wait(true);void load()
  return()=>{active=false;window.clearTimeout(timer)}
 },[query,cursors,revision,admin])
 return <main className="adminPage auditPage">
  <h1>{admin?'家庭操作记录':'我的操作记录'}</h1>
  <section><form onSubmit={e=>{
   e.preventDefault()
   const params=new URLSearchParams()
   new FormData(e.currentTarget).forEach((v,k)=>{
    if(v)params.set(k,k==='start'||k==='end'?String(new Date(String(v)).getTime()/1000+(k==='end'?59.999:0)):String(v))
   })
   filter(params.toString());page([])
  }}>
   {admin&&<label>操作者<select name="member"><option value="">全部成员</option>{accounts.map(m=><option key={m.id} value={m.id}>{m.username}</option>)}</select></label>}
   <label>类型<select name="category"><option value="">全部类型</option>{['账号','成员','访客授权','设备','场景','自动调节','敏感操作','配置','户型','历史','其他'].map(t=><option key={t}>{t}</option>)}</select></label>
   <label>结果<select name="result"><option value="">全部结果</option>{['success','pending','failed','partial','timeout','skipped','denied','interrupted','accepted'].map(t=><option key={t} value={t}>{results[t]}</option>)}</select></label>
   <label>开始时间<input name="start" type="datetime-local"/></label>
   <label>结束时间<input name="end" type="datetime-local"/></label>
   <input name="q" aria-label="搜索记录" placeholder="搜索账号、设备或操作"/>
   <button className="primary">查询</button>
   <button type="reset" onClick={()=>{filter('');page([])}}>重置</button>
   <button type="button" onClick={()=>refresh(v=>v+1)}>刷新记录</button>
  </form>
  <p>展开操作查看详情。设备和场景以最终回执为准，旧记录只保留当时的接口结果。</p>
  {loading?<p>正在读取…</p>:<AuditTable entries={entries} open={open}/>}
  <div className="grantToolbar"><button disabled={!cursors.length||loading} onClick={()=>page(cursors.slice(0,-1))}>上一页</button>
   第 {cursors.length+1} 页
   <button disabled={entries.length<100||loading} onClick={()=>page([...cursors,entries[entries.length-1].id])}>下一页</button>
  </div></section>
 </main>
}
