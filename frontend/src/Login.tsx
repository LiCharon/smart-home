import {useState} from 'react'
import {ArrowRight,Eye,EyeOff,KeyRound} from 'lucide-react'
import {api,useHome,type Session} from './model'
import mark from './qiju.svg'
import welcome from './welcome.svg'
import './login.css'

export function Login({signedIn}:{signedIn:(session:Session)=>void}){
 const [username,setUsername]=useState('')
 const [password,enter]=useState(''),[visible,reveal]=useState(false)
 const [busy,lock]=useState(false),[error,warn]=useState('')
 async function login(){
  if(busy)return
  lock(true);warn('');useHome.setState({error:''})
  try{
   signedIn(await api<Session>('session','POST',{username,password}))
   enter('')
  }catch(e){
   reveal(false)
   warn(e instanceof TypeError?'无法连接家庭服务，请检查启动窗口。':e instanceof Error?e.message:'登录失败，请重试。')
  }finally{lock(false)}
 }
 return <div className="login"><div className="entry">
 <div className="welcomeArt"><img src={welcome} alt=""/><div className="brand"><img width="40" src={mark} alt=""/>智能家居系统</div></div>
 <form onSubmit={e=>{e.preventDefault();login()}}>
 <h1>欢迎回家</h1><p>登录智能家居系统，查看户型与设备状态</p>
 <label htmlFor="home-username">成员账号</label>
 <div className="passField"><input id="home-username" autoComplete="username" placeholder="请输入账号"
 value={username} required maxLength={40} disabled={busy} onChange={e=>{setUsername(e.target.value.trim());warn('')}}/></div>
 <label htmlFor="home-password">账号密码</label>
 <div className="passField"><KeyRound/>
 <input id="home-password" type={visible?'text':'password'} autoComplete="current-password" placeholder="请输入密码" value={password}
 aria-invalid={!!error} aria-describedby="login-note" required disabled={busy} onChange={e=>{enter(e.target.value);warn('')}}/>
 <button type="button" aria-label={visible?'隐藏口令':'显示口令'} disabled={busy} onClick={()=>reveal(!visible)}>{visible?<EyeOff/>:<Eye/>}</button></div>
 <div id="login-note">{error?<span role="alert">{error}</span>:<small>初始账号和密码见项目运行目录下的账号 JSON 文件</small>}</div>
 <button className="primary" disabled={busy}>{busy?'正在登录…':'进入我的家'}<ArrowRight/></button>
 </form></div></div>
}
