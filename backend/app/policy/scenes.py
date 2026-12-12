from math import floor
from uuid import uuid4
import asyncio
from ..data.db import db, load, dump, now, config, emit, Error, require
from ..control import service


def latest(c):
    r=c.execute('SELECT * FROM environment_logs ORDER BY id DESC LIMIT 1').fetchone()
    return (load(r['value'])|{'time':r['time']}) if r else {}


def valid(env):
    return env.get('online') and now()-env['time']<=config()['automation']['maxAge']


def climate(env,state):
    if not valid(env):
        return [],'环境读数缺失、离线或过期'
    t,out,h=env['indoor'],env['outdoor'],env['humidity']
    season=env['season']
    if season not in ('夏季','冬季'):
        return [],'春秋建议自然通风'
    summer=season=='夏季'
    raw=27-.2*(t-30)-.1*max(0,out-t)-.02*max(0,h-60) if summer else 20+.2*(18-t)+.1*max(0,t-out)
    low,high=(24,28) if summer else (18,22)
    limits=config()['capabilities']['ac']['temperature']
    low,high=max(low,limits[0]),min(high,limits[1])
    if low>high:
        return [],'季节区间与设备范围不相交'
    target=max(low,min(high,floor(raw+.5)))
    mode='制冷' if summer else '制热'
    diff=(t-target)*(1 if summer else -1)
    why=f'{season} · 室内 {t}°C / 室外 {out}°C / 湿度 {h}% · 计算 {raw:.2f}°C → 目标 {target}°C'
    if abs(diff)<.5:
        return [],why+'，处于 ±0.5°C 滞回带，保持当前状态'
    if diff<=-.5:
        return [('power',False)],why+'，已达舒适区，关闭'
    return [('power',True),('mode',mode),('temperature',target)],why+'，启动'+mode


def plan(c,key):
    cfg=config()
    env=latest(c)
    auto=key=='adaptive'
    scene=cfg['automation'] if auto else cfg['scenes'][key]
    rooms={r['id']:r['name'] for r in c.execute('SELECT * FROM rooms')}
    actions=[]
    reasons=[]
    for d in service.devices(c):
        if not d['furnitureId'] or ('room' in scene and rooms[d['room']]!=scene['room']):
            continue
        kind=d['type']
        seq=[]
        reason=''
        if kind=='ac' and key!='away':
            seq,reason=climate(env,d['state'])
            reasons.append(reason)
        elif kind=='lamp':
            if auto:
                if valid(env) and (env['lux']<scene['dark'] or env['lux']>scene['bright']):
                    seq=[('power',env['lux']<scene['dark'])]
                    reasons.append(f"照度 {env['lux']} lx")
            else:
                seq=[('power',key!='away')]
                if key!='away':
                    seq.append(('brightness',scene['brightness']))
        elif kind=='curtain' and not auto:
            seq=[('opening',scene['opening'])]
        elif kind=='ac':
            seq=[('power',False)]
        if not seq and reason and not auto:
            seq=[('skip',reason)]
        for cap,v in seq:
            if auto and d['state'][cap]==v:
                continue
            actions.append([d['id'],d['name'],cap,v])
    return actions,'；'.join(dict.fromkeys(reasons)) or '按场景配置执行',scene


def start(key,rid):
    with db() as c:
        existing=c.execute('SELECT * FROM scene_runs WHERE id=?',(rid,)).fetchone()
        if existing:
            require(existing['scene']==key,'场景请求编号冲突',409)
            return rid
        require(key in [*config()['scenes'],'adaptive'],'未知场景')
        running=c.execute("SELECT scene FROM scene_runs WHERE status='pending'").fetchone()
        require(not running,'已有场景执行中',409)
        actions,why,cfg=plan(c,key)
        if not actions:
            if key=='adaptive':
                c.execute("UPDATE automation_rules SET reason=?",(why+' · 无需调整',))
                return
            raise Error('没有符合场景房间条件的已布置设备')
        c.execute("INSERT INTO scene_runs VALUES(?,?,'pending',?,?,?)",(rid,key,why,now(),dump(cfg)))
        for i,(did,name,cap,val) in enumerate(actions):
            c.execute("INSERT INTO scene_actions VALUES(?,?,?,?,'pending','')",
                      (rid,i,did,f'{name} · {cap} = {val}'))
        emit(c,'scene.updated',rid)
    service.launch(run(key,rid,actions,cfg))
    return rid


async def run(key,rid,actions,cfg):
    blocked=set()
    counts=[]
    for i,(did,name,cap,val) in enumerate(actions):
        if i:
            await asyncio.sleep(cfg.get('delayMs',0)/1000)
        if cap=='skip' or did in blocked or ('failed' in counts and not cfg.get('continueOnError',True)):
            status,reason='skipped',val if cap=='skip' else '前置动作未完成'
        else:
            try:
                _,task=service.submit(did,cap,val,uuid4().hex,key)
                status,reason=await task
            except Error as e:
                status,reason='skipped',str(e)
        if status!='success':
            blocked.add(did)
        counts.append(status)
        with db() as c:
            c.execute('UPDATE scene_actions SET status=?,reason=? WHERE run=? AND position=?',(status,reason,rid,i))
            emit(c,'scene.updated',rid)
    with db() as c:
        result='success' if all(v=='success' for v in counts) else 'partial' if 'success' in counts else 'skipped' if set(counts)=={'skipped'} else 'failed'
        c.execute('UPDATE scene_runs SET status=? WHERE id=?',(result,rid))
        if key=='adaptive':
            c.execute("UPDATE automation_rules SET reason=?",('自动调节完成，详见执行记录',))
        emit(c,'scene.updated',rid)


def auto():
    with db() as c:
        enabled=c.execute('SELECT enabled FROM automation_rules').fetchone()[0]
    if enabled:
        try:
            start('adaptive',uuid4().hex)
        except Error as e:
            with db() as c:
                c.execute('UPDATE automation_rules SET reason=?',(str(e),))
