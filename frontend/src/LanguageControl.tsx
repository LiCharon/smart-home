import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MessageSquareText, X } from 'lucide-react'
import { api, type Command } from './model'
import './language-control.css'

type Choice = { id: string; room: string; name: string }
type Preview = {
  room: string; device: string; action: string; parameter: string
  source: 'model' | 'keywords'; token: string; expiresIn: number
}
const examples = ['打开客厅灯', '把客厅空调调到26度', '把主卧窗帘打开一半', '开启主卧加湿器']

export function LanguageControl({powered}: {powered: boolean}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [local, setLocal] = useState(false)
  const [preview, setPreview] = useState<Preview>()
  const [choices, setChoices] = useState<Choice[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  function reset(value: string) {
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
    }}><MessageSquareText size={17}/>语句控制</button>
    {createPortal(<dialog ref={dialog} className="language-control" aria-labelledby="language-title"
      onClose={() => reset('')} onCancel={e => { if (busy) e.preventDefault() }}>
      <div className="language-heading">
        <h2 id="language-title">语句控制</h2>
        <button type="button" aria-label="关闭语句控制" disabled={busy} onClick={() => dialog.current?.close()}><X size={18}/></button>
      </div>
      {!powered ? <p role="alert">总闸已断电，请先恢复供电。</p> : <>
        <p>一次控制一台设备。门锁和总闸请使用专用面板。</p>
        <form onSubmit={e => { e.preventDefault(); void parse() }}>
          <input ref={input} aria-label="控制语句" maxLength={200} value={text} disabled={busy} required
            placeholder="例如，把客厅空调调到 26 度" onChange={e => reset(e.target.value)}/>
          <button className="primary" type="submit" disabled={busy || !text.trim()}>解析指令</button>
        </form>
        <div className="language-samples">{examples.map(s => <button key={s} type="button" disabled={busy}
          onClick={() => { reset(s); input.current?.focus() }}>{s}</button>)}</div>
        <label><input type="checkbox" checked={local} disabled={busy}
          onChange={e => {setLocal(e.target.checked); reset(text)}}/>仅本地解析</label>
        <small>{local ? '只使用本地关键词规则，不调用模型。' :
          '配置模型后会发送语句和目标设备信息，服务不可用时自动转为本地解析。请勿输入密码。'}</small>
        <p role="status" aria-live="polite">{message}</p>
        {choices.length > 0 && <div className="language-choices">{choices.map(d =>
          <button type="button" key={d.id} disabled={busy} onClick={() => void parse(d.id)}>
            {d.room} · {d.name} · {d.id.slice(-6)}
          </button>)}</div>}
        {preview && <section className="language-preview">
          <div className="language-heading"><b>请核对本次操作</b>
            <small>{preview.source === 'model' ? '模型解析' : '本地关键词解析'}</small></div>
          <dl>{[['房间',preview.room], ['设备',preview.device], ['动作',preview.action],
            ['参数',preview.parameter]].map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
          <p>确认在 {preview.expiresIn} 秒内有效。调节参数不会自动开机。</p>
          <div className="language-actions">
            <button type="button" onClick={() => reset(text)}>取消</button>
            <button className="primary" type="button" disabled={busy} onClick={confirm}>确认执行</button>
          </div>
        </section>}
      </>}
    </dialog>, document.body)}
  </>
}
