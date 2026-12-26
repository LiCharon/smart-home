"""Per-device guest permissions. Templates are materialized only when saved."""
from . import automation, equipment, homes, members
from .db import now, require

CONTROL={'lamp','ac','curtain','purifier','smart-tv','humidifier','dehumidifier','exhaust'}


def choices(c):
    rooms={r['id']:r['name'] for r in homes.rooms(c)}
    return [dict(id=d['id'],name=d['name'],room=d['room'],roomName=rooms[d['room']],
                 type=d['type'],controllable=d['type'] in CONTROL)
            for d in equipment.devices(c) if d['furnitureId']]


def recommended(options,bedroom=None):
    result={}
    for d in options:
        kind=d['type']
        if d['roomName']=='客厅' or d['room']==bedroom:
            if kind in ('lamp','curtain','ac','smart-tv','sensor'):
                result[d['id']]='view' if kind=='sensor' else 'control'
        elif d['roomName'] in ('卫生间','卫浴','浴室') and kind in ('lamp','exhaust'):
            result[d['id']]='control'
    return result


def current(c,mid):
    row=c.execute('SELECT * FROM guest_access WHERE member_id=?',(mid,)).fetchone()
    if not row:
        return dict(status='none',expires=None,devices={})
    expired=row['expired'] or (row['expires'] is not None and row['expires']<=now())
    devices=dict(c.execute('SELECT device,permission FROM guest_devices WHERE member_id=?',(mid,)))
    return dict(status='expired' if expired else 'active',expires=row['expires'],devices=devices)


def expire(c):
    rows=c.execute('SELECT member_id FROM guest_access WHERE expired=0 AND expires<=?',(now(),)).fetchall()
    for row in rows:
        mid=row['member_id']
        c.execute('UPDATE guest_access SET expired=1 WHERE member_id=?',(mid,))
        release(c,mid)
        members.event(c,None,'访客授权','授权到期',members.get(c,mid)['username'])


def release(c,mid):
    c.execute('UPDATE devices SET hold=?,guest_hold=NULL WHERE guest_hold=?',(now(),mid))


def clear(c,mid):
    release(c,mid)
    c.execute('DELETE FROM guest_access WHERE member_id=?',(mid,))


def save(c,mid,devices,expires):
    account=members.get(c,mid)
    require(account['role']=='guest' and account['active'],'请选择启用的访客账号',409)
    require(expires is None or expires>now(),'截止时间必须晚于当前时间')
    options={d['id']:d for d in choices(c)}
    for did,level in devices.items():
        require(did in options,'设备已移除或未布放')
        require(level=='view' or (level=='control' and options[did]['controllable']),'该设备不可授权控制')
    expire(c)
    clear(c,mid)
    if devices:
        c.execute('INSERT INTO guest_access(member_id,expires) VALUES(?,?)',(mid,expires))
        c.executemany('INSERT INTO guest_devices VALUES(?,?,?)',[(mid,k,v) for k,v in devices.items()])
    return current(c,mid)


def blocked(c,mid,d,grant):
    if grant['status']!='active' or not d or not d['furnitureId'] or grant['devices'].get(d['id'])!='control' or d['type'] not in CONTROL:
        return '设备未授权控制'
    if automation.rule(c)['away']:
        return '离家期间仅可查看'
    if equipment.held(d) and d['guest_hold']!=mid:
        return '设备已由其他人接管'
    return ''


def authorize(c,mid,did):
    d=next((d for d in equipment.devices(c) if d['id']==did),None)
    reason=blocked(c,mid,d,current(c,mid))
    require(not reason,reason,403)
    return d


def visible(c,mid,capabilities):
    grant=current(c,mid)
    result=[]
    if grant['status']=='active':
        for d in equipment.devices(c):
            level=grant['devices'].get(d['id'])
            if not level or not d['furnitureId']:
                continue
            reason=blocked(c,mid,d,grant) if level=='control' else '仅查看'
            result.append({k:d[k] for k in ('id','name','type','online','sync','state','updated')}|
                          dict(permission=level,blocked=reason,rules=capabilities[d['type']] if not reason else {}))
    return dict(status=grant['status'],expires=grant['expires'],devices=result)
