from math import floor
from uuid import uuid4
import asyncio
from ..data import automation, homes, equipment, settings, house_controls, members, grants
from ..data.db import db, now, config, emit, Error, require
from ..control import service
from . import humidity


def unavailable(env):
    if not env.get('time'):
        return '尚未提交环境读数'
    if not env.get('online'):
        return '最近一次环境读数被标记为无效'
    return ''


def valid(env):
    return not unavailable(env) and now()-env['time']<=config()['automation']['maxAge']


def climate(env,state,*,allow_historical=False):
    issue=unavailable(env)
    if issue:
        return [],issue
    if allow_historical and now()-env['time']>300:
        return [],'上次采样已超过 5 分钟，跳过温控，请重新采样'
    historical=not valid(env)
    if historical and not allow_historical:
        return [],'上次采样已超过自动控制有效期'
    source='沿用上次有效模拟采样 · ' if historical else ''
    t,out,h=env['indoor'],env['outdoor'],env['humidity']
    season=env['season']
    if season not in ('夏季','冬季'):
        return [],source+'春秋建议自然通风'
    summer=season=='夏季'
    raw=27-.2*(t-30)-.1*max(0,out-t)-.02*max(0,h-60) if summer else 20+.2*(18-t)+.1*max(0,t-out)
    low,high=(24,28) if summer else (18,22)
    limits=config()['capabilities']['ac']['temperature']
    low,high=max(low,limits[0]),min(high,limits[1])
    if low>high:
        return [],source+'季节区间与设备范围不相交'
    target=max(low,min(high,floor(raw+.5)))
    mode='制冷' if summer else '制热'
    diff=(t-target)*(1 if summer else -1)
    why=source+f'{season} · 室内 {t}°C / 室外 {out}°C / 湿度 {h}% · 计算 {raw:.2f}°C → 目标 {target}°C'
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


def manual_steps(key, scene, device, room_name, env):
    kind=device['type']
    in_room=key=='away' or not scene.get('room') or scene['room']==room_name
    if key=='sleep':
        if kind=='curtain':
            return [('opening',scene['opening'])],''
        if not in_room and kind in ('lamp','ac'):
            return [('power',False)],''
    if not in_room:
        return [],''
    if kind=='curtain':
        return [('opening',scene['opening'])],''
    if key=='away':
        if kind in ('lamp','ac','bath-heater','exhaust','towel-warmer') or kind in humidity.OPPOSITE:
            return [('power',False)],''
        return [],''
    if kind=='lamp':
        steps=[('power',True),('brightness',scene['brightness'])]
        if 'colorTemp' in scene:
            steps.append(('colorTemp',scene['colorTemp']))
        return steps,''
    if kind=='ac':
        return climate(env,device['state'],allow_historical=True)
    return [],''


def custom_actions(c,scene):
    devices={d['id']:d for d in equipment.devices(c) if d['furnitureId']}
    actions=[]
    for step in scene['steps']:
        d=devices.get(step['device'])
        require(d,'场景设备已移除或未布放，请重新编辑',409)
        service.validate_action(d,step['capability'],step['value'])
        actions.append((d['id'],d['name'],step['capability'],step['value']))
    return actions


def plan(c,key):
    cfg=settings.current(c)
    env=automation.latest(c)
    auto=key=='adaptive'
    scene=cfg['automation'] if auto else cfg['scenes'][key]
    if 'steps' in scene:
        return custom_actions(c,scene),scene['name']+' · 按自定义顺序执行',scene
    rooms={r['id']:r['name'] for r in homes.rooms(c)}
    actions=[]
    humidity_off=[]
    humidity_on=[]
    reasons=[]
    devices=equipment.devices(c)
    if auto:
        if automation.rule(c)['away']:
            return [],'离家中，暂停环境自动调节，执行回家后恢复',scene
        if not valid(env):
            return [],unavailable(env) or '上次采样已超过自动控制有效期',scene
        climate_enabled=automation.rule(c)['enabled']
        humidity_target=humidity.target(env['humidity'],scene)
        humidity_action={'humidifier':'开启加湿器','dehumidifier':'开启除湿器'}.get(humidity_target,'关闭独立湿度设备')
        if humidity.installed(devices):
            reasons.append(f"全屋湿度 {env['humidity']:g}% · {humidity_action}")
        if climate_enabled and env.get('occupied') is False:
            reasons.append('全屋无人，优先关闭灯和空调，窗帘保持原状')
        elif climate_enabled and env.get('occupied') is None:
            reasons.append('在家状态未知，沿用光照与温控规则')
    for d in devices:
        if not d['furnitureId']:
            continue
        kind=d['type']
        if auto and kind in humidity.OPPOSITE:
            turn_on=kind==humidity_target
            if d['state']['power']!=turn_on:
                if equipment.held(d):
                    reasons.append(d['name']+'手动接管中')
                elif d['online']:
                    (humidity_on if turn_on else humidity_off).append([d['id'],d['name'],'power',turn_on])
            continue
        if auto and not climate_enabled:
            continue
        seq=[]
        reason=''
        if not auto:
            seq,reason=manual_steps(key,scene,d,rooms[d['room']],env)
            if reason:
                reasons.append(reason)
        elif env.get('occupied') is False:
            if kind in ('lamp','ac'):
                seq=[('power',False)]
        elif kind=='ac':
            seq,reason=adaptive_ac(env,d['state'],scene)
            reasons.append(reason)
        elif kind=='lamp' and (env['lux']<scene['dark'] or env['lux']>scene['bright']):
            seq=[('power',env['lux']<scene['dark'])]
            reasons.append(f"照度 {env['lux']:g} lx")
        if not seq and reason and not auto:
            seq=[('skip',reason)]
        for cap,v in seq:
            if auto and d['state'][cap]==v:
                continue
            actions.append([d['id'],d['name'],cap,v])
    return humidity_off+humidity_on+actions,'；'.join(dict.fromkeys(reasons)) or '按场景配置执行',scene


def start(key,rid,member_id=None):
    with db(write=True) as c:
        existing=automation.get_run(c,rid)
        if existing:
            require((existing['scene'],existing['member_id'])==(key,member_id),'场景请求编号冲突',409)
            return rid
        require(key=='adaptive' or key in settings.current(c)['scenes'],'未知场景',404)
        require(house_controls.powered(c),'总闸已断电',409)
        running=automation.running(c)
        require(not running,'已有场景执行中',409)
        actions,why,cfg=plan(c,key)
        returning=key=='home' and automation.rule(c)['away']
        if not actions and not returning and key!='away':
            if key=='adaptive':
                automation.set_reason(c,why+' · 无需调整')
                return
            raise Error('没有符合场景房间条件的已布置设备')
        if key in ('away','home'):
            automation.set_away(c,key=='away')
            why=('已进入离家模式，暂停环境自动调节' if key=='away' else '已退出离家模式' if returning else '回家')+' · '+(why if actions else '没有匹配的设备')
        steps=[(did,f'{name} · {cap} = {val}') for did,name,cap,val in actions]
        sampled_at=automation.latest(c).get('time',0)
        automation.insert_run(c,rid,key,why,cfg,steps,member_id)
        if key=='adaptive':
            members.event(c,None,'自动调节','环境自动调节','全屋',202,rid)
        emit(c,'scene.updated',rid)
    service.launch(run(key,rid,actions,cfg,member_id,sampled_at,returning))
    return rid


async def run(key,rid,actions,cfg,member_id,sampled_at,returning=False):
    stopped=False
    blocked=set()
    counts=[]
    for i,(did,name,cap,val) in enumerate(actions):
        if i:
            delay=cfg['steps'][i]['delayMs'] if 'steps' in cfg else cfg.get('delayMs',0)
            if not stopped:
                await asyncio.sleep(delay/1000)
        if cap=='skip' or did in blocked or stopped:
            status,reason='skipped',val if cap=='skip' else '前置动作未完成'
        else:
            try:
                _,task=service.submit(did,cap,val,uuid4().hex,key,member_id)
                status,reason=await task
            except Error as e:
                status,reason='skipped',str(e)
        if status!='success':
            blocked.add(did)
        if status in ('failed','timeout') and not cfg.get('continueOnError',True):
            stopped=True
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
        recheck=(returning or automation.latest(c).get('time',0)>sampled_at) and (
            automation.rule(c)['enabled'] or humidity.installed(equipment.devices(c))
        )
    if recheck:
        auto()


def auto():
    with db() as c:
        enabled=automation.rule(c)['enabled'] or humidity.installed(equipment.devices(c))
    if enabled:
        try:
            start('adaptive',uuid4().hex)
        except Error as e:
            with db() as c:
                automation.set_reason(c,str(e))


async def watch_takeovers():
    while True:
        await asyncio.sleep(.5)
        with db() as c:
            grants.expire(c)
            ready=equipment.has_expired_holds(c) and not automation.running(c) and not equipment.any_pending(c)
        if not ready:
            continue
        with db(write=True) as c:
            if automation.running(c) or equipment.any_pending(c):
                continue
            expired=equipment.expire_holds(c)
            for did in expired:
                emit(c,'state.updated',did)
        if expired:
            auto()
