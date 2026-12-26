import {useEffect,useState,type FormEvent} from 'react'
import {api,report,roleNames,type Member,type Role} from './model'
import './admin.css'

import {GuestAccess} from './GuestAccess'
import {AuditTable,type Entry} from './Audit'
const roles = Object.entries(roleNames).map(([value,label])=><option key={value} value={value}>{label}</option>)

export function Members({viewer,onRevoked}:{viewer:Member,onRevoked:()=>void}){
 const [members,setMembers]=useState<Member[]>()
 const [audit,setAudit]=useState<Entry[]>([])
 const [creatingGuest,guest]=useState(false)
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 async function refresh(){
  const [accounts,log]=await Promise.all([api<Member[]>('members'),api<Entry[]>('audit')])
  setMembers(accounts)
  setAudit(log)
 }
 useEffect(()=>{refresh().catch(report)},[])

 async function submit(e:FormEvent<HTMLFormElement>,path:string,method:string,body:unknown,message:string,revokeSelf=false){
  e.preventDefault()
  if(busy)return
  const form=e.currentTarget
  setBusy(true)
  setNotice('')
  try{
   await api(path,method,body)
   if(revokeSelf){onRevoked();return}
   if(method!=='PATCH')form.reset()
   if(path==='members')guest(false)
   setNotice(message)
   await refresh()
  }catch(error){report(error)}
  finally{setBusy(false)}
 }

 return <main className="adminPage memberSettings">
  <h1>成员管理</h1>
  <section>
   <h2>创建账号</h2>
   <form onSubmit={e=>{
    const data=new FormData(e.currentTarget)
    void submit(e,'members','POST',{...Object.fromEntries(data),ordinary:data.get('ordinary')==='on'},'成员账号已创建')
   }}>
    <label>成员账号<input name="username" autoComplete="off" required maxLength={40} pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]{0,39}" title="以字母或数字开头，可包含字母、数字、下划线和连字符"/></label>
    <label>初始密码<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={256}/></label>
    <label>角色<select aria-label="角色" name="role" defaultValue="member" onChange={e=>guest(e.target.value==='guest')}>{roles}</select></label>
    {creatingGuest&&<label className="check"><input type="checkbox" name="ordinary" defaultChecked/>普通访客 · 24 小时（客厅基础设备、卫生间灯和排气扇）</label>}
    {creatingGuest&&<small>取消勾选可先创建无权限账号。创建后点击设备授权，可设置留宿或自定义权限。</small>}
    <button className="primary" disabled={busy}>创建成员</button>
   </form>
  </section>
  {notice&&<p role="status">{notice}</p>}
  <section>
   <h2>家庭成员</h2>
   {!members&&<p>正在读取成员…</p>}
   {members?.map(account=><article key={account.id}>
    <h3>{account.username}{account.id===viewer.id&&<small>（当前账号）</small>}</h3>
    <form key={account.role+account.active} onSubmit={e=>{
     const data=new FormData(e.currentTarget)
     const role=data.get('role') as Role
     const active=data.get('active')==='on'
     const revokeSelf=account.id===viewer.id&&(role!==account.role||active!==!!account.active)
     if(revokeSelf&&!confirm('更新当前账号后需要重新登录，确定保存？')){e.preventDefault();return}
     void submit(e,'members/'+account.id,'PATCH',{role,active},'成员权限已保存',revokeSelf)
    }}>
     <label>角色<select aria-label="角色" name="role" defaultValue={account.role}>{roles}</select></label>
     <label className="check"><input name="active" type="checkbox" defaultChecked={!!account.active}/>允许登录</label>
     <button disabled={busy}>保存权限</button>
    </form>
    <form onSubmit={e=>{
     const password=new FormData(e.currentTarget).get('password')
     if(!confirm('重置密码会使该账号的会话退出，确定重置？')){e.preventDefault();return}
     void submit(e,'members/'+account.id+'/password','PUT',{password},'密码已重置',account.id===viewer.id)
    }}>
     <label>新密码<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={256}/></label>
     <button disabled={busy}>重置密码</button>
    </form>
    {account.role==='guest'&&<GuestAccess account={account} refresh={refresh}/>}
   </article>)}
  </section>
  <section>
   <div className="row"><h2>最近操作</h2><button onClick={()=>refresh().catch(report)}>刷新记录</button></div>
   <AuditTable entries={audit.slice(0,10)}/>
  </section>
 </main>
}
