import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Sparkles, X, Lightbulb, Snowflake, Blinds, Fan, ArrowUpRight, ArrowRight, CheckCircle2, ShieldCheck, LoaderCircle } from 'lucide-react'
import { api, type Command, type Device } from './model'
import './language-control.css'

type Choice = { id: string; room: string; name: string }
type Preview = {
  room: string; device: string; action: string; parameter: string
  source: 'model' | 'keywords'; token: string; expiresIn: number
}
const suggestions = [
  {type:'lamp', icon:Lightbulb, label:'照明', phrase:(name:string) => '打开'+name},
  {type:'ac', icon:Snowflake, label:'温度', phrase:(name:string) => '把'+name+'调到26度'},
  {type:'curtain', icon:Blinds, label:'窗帘', phrase:(name:string) => '把'+name+'打开一半'},
  {type:'exhaust', icon:Fan, label:'卫浴', phrase:(name:string) => '开启'+name},
]

export function LanguageControl({powered, devices}: {powered: boolean; devices: Device[]}) {
  const examples = suggestions.flatMap(item => {
    const device = devices.find(d => d.furnitureId && d.type === item.type && d.online)
    return device ? [{...item, text:item.phrase(device.name)}] : []
  })
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [local, setLocal] = useState(false)
  const [preview, setPreview] = useState<Preview>()
  const [choices, setChoices] = useState<Choice[]>([])
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState(false)
  const [message, setMessage] = useState('')

  function reset(value: string) {
    setSuccess(false)
    setText(value)
    setPreview(undefined)
    setChoices([])
    setMessage('')
  }

  useEffect(() => {
    if (!powered) reset('')
  }, [powered])

  useEffect(() => {
    if (!preview) return
    const timer = setTimeout(() => {
      setPreview(undefined)
      setMessage('确认已过期，请重新解析。')
    }, preview.expiresIn * 1000)
    return () => clearTimeout(timer)
  }, [preview])

  async function parse(selection?: string) {
    if (busy || !powered || !text.trim()) return
    reset(text)
    setBusy(true)
    setMessage('正在解析指令…')
    try {
      const result = await api<Preview | {choices: Choice[]}>('language/preview', 'POST',
        {text, selection, localOnly: local})
      if ('choices' in result) {
        setChoices(result.choices)
        setMessage('匹配到多台设备，请选择一台。')
      } else {
        setPreview(result)
        setMessage('')
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '解析失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    if (busy || !powered || !preview) return
    setBusy(true)
    setPreview(undefined)
    setMessage('正在等待设备确认…')
    try {
      let command = await api<Command>('language/confirm', 'POST', { token: preview.token })
      for (let i = 0; i < 25 && command.status === 'pending'; i++) {
        await new Promise(resolve => setTimeout(resolve, 240))
        command = await api<Command>('commands/' + command.id)
      }
      const label = command.status === 'success' ? '执行成功' : command.status === 'pending'
        ? '已受理，请查看设备状态' : '未执行成功'
      setSuccess(command.status === 'success')
      setMessage([preview.device, label, command.reason, command.operator].filter(Boolean).join(' · '))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '无法确认执行结果，请先核对设备状态')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <button type="button" className="language-entry" onClick={() => {
      dialog.current?.showModal()
      input.current?.focus()
    }}><Sparkles size={16}/>语句控制</button>
    {createPortal(<dialog ref={dialog} className="language-control" aria-labelledby="language-title"
      onClose={() => reset('')} onCancel={e => { if (busy) e.preventDefault() }}>
      <div className="language-heading">
        <span className="language-icon"><Sparkles size={23}/></span>
        <div><h2 id="language-title">语句控制</h2><small>输入一条指令，核对后再执行</small></div>
        <button type="button" aria-label="关闭语句控制" disabled={busy} onClick={() => dialog.current?.close()}><X size={18}/></button>
      </div>
      {!powered ? <p role="alert">总闸已断电，请先恢复供电。</p> : <>
        <form onSubmit={e => { e.preventDefault(); void parse() }}>
          <input ref={input} aria-label="控制语句" maxLength={200} value={text} disabled={busy} required
            placeholder="输入一条设备指令…" onChange={e => reset(e.target.value)}/>
          <button className="primary" type="submit" disabled={busy || !text.trim()}>解析指令<ArrowRight size={16}/></button>
        </form>
        <div className="language-mode">
          <label><input type="checkbox" checked={local} disabled={busy}
            onChange={e => {setLocal(e.target.checked); reset(text)}}/>仅本地解析</label>
          <small>{local ? '仅使用本机关键词，不向模型发送数据。' :
            '配置模型后会发送语句和目标设备信息，失败时转为本地解析。'}</small>
        </div>
        <p role="status" aria-live="polite" data-success={success}>
          {busy ? <LoaderCircle size={18}/> : success && <CheckCircle2 size={18}/>}{message}
        </p>
        {!busy && !preview && !choices.length && examples.length > 0 && <>
          <h3>试试这样说</h3>
          <div className="language-samples">{examples.map(({type, icon:Icon, label, text:phrase}) =>
            <button key={type} type="button" data-type={type}
              onClick={() => { reset(phrase); input.current?.focus() }}>
              <i><Icon size={19}/></i><span><small>{label}</small>{phrase}</span><ArrowUpRight size={15}/>
            </button>)}</div>
        </>}
        {choices.length > 0 && <div className="language-choices">{choices.map(d =>
          <button type="button" key={d.id} disabled={busy} onClick={() => void parse(d.id)}>
            {d.room} · {d.name} · {d.id.slice(-6)}
          </button>)}</div>}
        {preview && <section className="language-preview">
          <div className="language-heading"><b>请核对本次操作</b>
            <small>{preview.source === 'model' ? '模型解析' : '本地关键词解析'}</small></div>
          <dl>{[['房间',preview.room], ['设备',preview.device], ['动作',preview.action],
            ['参数',preview.parameter]].map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
          <p>确认在 {preview.expiresIn} 秒内有效。{preview.action !== '电源' && '调节参数不会自动开机。'}</p>
          <div className="language-actions">
            <button type="button" onClick={() => reset(text)}>取消</button>
            <button className="primary" type="button" disabled={busy} onClick={confirm}>确认执行</button>
          </div>
        </section>}
        <small className="language-note"><ShieldCheck size={15}/>每次控制一台设备。门锁和总闸请用专用面板，请勿输入密码。</small>
      </>}
    </dialog>, document.body)}
  </>
}
