import asyncio
from ..data.db import db, now, dump, load, emit, require, config
from ..devices.simulator import execute

tasks=set()


def launch(work):
    task=asyncio.create_task(work)
    tasks.add(task)
    task.add_done_callback(tasks.discard)
    return task


def devices(c):
    rows=c.execute("""SELECT d.*,s.value,s.version,s.updated,s.sync,f.id AS furnitureId
        FROM devices d JOIN device_states s ON s.device=d.id LEFT JOIN furniture f ON f.device=d.id""")
    return [dict(**dict(r),state=load(r['value']),online=r['fault']!='offline') for r in rows]


def report(c,did,changes):
    row=c.execute('SELECT value FROM device_states WHERE device=?',(did,)).fetchone()
    t=now()
    c.execute('UPDATE device_states SET value=?,version=version+1,updated=?,sync=0 WHERE device=?',
              (dump(load(row[0])|changes),t,did))
    for name,value in changes.items():
        c.execute('INSERT INTO device_state_logs(device,capability,value,time) VALUES(?,?,?,?)',
                  (did,name,dump(value),t))
    emit(c,'state.updated',did)


def submit(did,cap,value,rid,source='manual'):
    with db() as c:
        old=c.execute('SELECT * FROM commands WHERE id=?',(rid,)).fetchone()
        if old:
            require((old['device'],old['capability'],old['value'])==(did,cap,dump(value)),
                    '请求编号已用于其他命令',409)
            return dict(old),None
        d=next((d for d in devices(c) if d['id']==did),None)
        require(d,'设备不存在',404)
        rule=config()['capabilities'][d['type']].get(cap)
        valid=type(rule)==bool and type(value)==bool
        if isinstance(rule,list):
            valid=(type(value)==int and rule[0]<=value<=rule[1]) if type(rule[0])==int else value in rule
        require(valid,'能力只读、未知或参数越界')
        require(not d['sync'] and not c.execute("SELECT 1 FROM commands WHERE device=? AND status='pending'",(did,)).fetchone(),'设备执行中或等待同步',409)
        if source=='manual':
            c.execute('UPDATE devices SET hold=? WHERE id=?',(now()+config()['automation']['holdSeconds'],did))
        else:
            require(d['hold']<=now(),'手动接管中',409)
        c.execute("INSERT INTO commands VALUES(?,?,?,?,?,'pending','执行中',?)",(rid,did,cap,dump(value),source,now()))
        emit(c,'command.updated',rid)
    return dict(id=rid,status='pending'),launch(finish(did,cap,value,rid,d['fault']))


async def finish(did,cap,value,rid,fault):
    status,reason=await execute(fault)
    with db() as c:
        if status=='success':
            report(c,did,{cap:value})
        elif status=='timeout':
            c.execute('UPDATE device_states SET sync=1 WHERE device=?',(did,))
        c.execute('UPDATE commands SET status=?,reason=? WHERE id=?',(status,reason,rid))
        emit(c,'command.updated',rid)
    if status=='timeout':
        await asyncio.sleep(1)
        with db() as c:
            report(c,did,{})
    return status,reason
