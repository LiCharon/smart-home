from math import floor
from uuid import uuid4
import asyncio
from ..data import automation, homes, equipment
from ..data.db import db, now, config, emit, Error, require
from ..control import service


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


def adaptive_ac(env,state,rule):
    steps,why=climate(env,state)
    if not valid(env) or env.get('occupied') is not True:
        return steps,why
    # An active heating/cooling demand has priority over humidity.
    if ('power',True) in steps:
        if env['humidity']>=rule['dryStart'] or state['mode']=='除湿':
            why+='，温控优先于除湿'
        return steps,why
    h=env['humidity']
    drying=state['power'] and state['mode']=='除湿'
    if h>=rule['dryStart']:
        return [('mode','除湿'),('power',True)],f"无需制冷或制热，湿度 {h:g}% 达到 {rule['dryStart']}%，开启除湿"
    if drying:
        if h<=rule['dryStop']:
            return [('power',False)],f"湿度 {h:g}% 已降至 {rule['dryStop']}% 或以下，停止除湿"
        return [],f"湿度 {h:g}% 尚未降至 {rule['dryStop']}%，继续除湿"
    return steps,why


def plan(c,key):
    cfg=config()
    env=automation.latest(c)
    auto=key=='adaptive'
    scene=cfg['automation'] if auto else cfg['scenes'][key]
    rooms={r['id']:r['name'] for r in homes.rooms(c)}
    actions=[]
    reasons=[]
    if auto:
        if not valid(env):
            return [],'环境读数缺失、离线或过期',scene
        if env.get('occupied') is False:
            reasons.append('全屋无人，优先关闭灯和空调，窗帘保持原状')
        elif env.get('occupied') is None:
            reasons.append('在家状态未知，沿用光照与温控规则')
    for d in equipment.devices(c):
        if not d['furnitureId'] or ('room' in scene and rooms[d['room']]!=scene['room']):
            continue
        kind=d['type']
        seq=[]
        reason=''
        if auto and env.get('occupied') is False:
            if kind in ('lamp','ac'):
                seq=[('power',False)]
        elif kind=='ac' and key!='away':
            seq,reason=adaptive_ac(env,d['state'],scene) if auto else climate(env,d['state'])
            reasons.append(reason)
        elif kind=='lamp':
            if auto:
                if env['lux']<scene['dark'] or env['lux']>scene['bright']:
                    seq=[('power',env['lux']<scene['dark'])]
                    reasons.append(f"照度 {env['lux']} lx")
                else:
                    reasons.append(f"照度 {env['lux']} lx，保持灯光")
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
        existing=automation.get_run(c,rid)
        if existing:
            require(existing['scene']==key,'场景请求编号冲突',409)
            return rid
        require(key in [*config()['scenes'],'adaptive'],'未知场景')
        running=automation.running(c)
        require(not running,'已有场景执行中',409)
        actions,why,cfg=plan(c,key)
        if not actions:
            if key=='adaptive':
                automation.set_reason(c,why+' · 无需调整')
                return
            raise Error('没有符合场景房间条件的已布置设备')
        steps=[(did,f'{name} · {cap} = {val}') for did,name,cap,val in actions]
        automation.insert_run(c,rid,key,why,cfg,steps)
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
            automation.finish_action(c,rid,i,status,reason)
            emit(c,'scene.updated',rid)
    with db() as c:
        result='success' if all(v=='success' for v in counts) else 'partial' if 'success' in counts else 'skipped' if set(counts)=={'skipped'} else 'failed'
        automation.finish_run(c,rid,result)
        if key=='adaptive':
            automation.set_reason(c,'自动调节完成，详见执行记录')
        emit(c,'scene.updated',rid)


def auto():
    with db() as c:
        enabled=automation.rule(c)['enabled']
    if enabled:
        try:
            start('adaptive',uuid4().hex)
        except Error as e:
            with db() as c:
                automation.set_reason(c,str(e))
