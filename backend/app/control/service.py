import asyncio
from ..data import equipment, house_controls, grants, members
from ..data.db import db, now, dump, emit, require, config, Error
from ..devices.simulator import execute
from ..policy.humidity import OPPOSITE

tasks=set()


def launch(work):
    task=asyncio.create_task(work)
    tasks.add(task)
    task.add_done_callback(tasks.discard)
    return task


def report(c,did,changes):
    equipment.record_state(c,did,changes)
    emit(c,'state.updated',did)


def validate_action(d,cap,value):
    rule=config()['capabilities'][d['type']].get(cap)
    valid=type(rule)==bool and type(value)==bool
    if isinstance(rule,list):
        valid=(type(value)==int and rule[0]<=value<=rule[1]) if type(rule[0])==int else type(value)==str and value in rule
    require(valid,'能力只读、未知或参数越界')


def submit(did,cap,value,rid,source='manual',member_id=None,guest_token=None):
    with db(write=True) as c:
        if source=='guest':
            actor=members.session_member(c,guest_token)
            require(actor and actor['id']==member_id and actor['role']=='guest','访客会话已失效',401)
            grants.authorize(c,member_id,did)
        old=equipment.command(c,rid)
        if old:
            require((old['device'],old['capability'],old['value'],old['member_id'])==
                    (did,cap,dump(value),member_id),
                    '请求编号已用于其他命令',409)
            return dict(old),None
        require(house_controls.powered(c),'总闸已断电',409)
        devices=equipment.devices(c)
        d=next((d for d in devices if d['id']==did),None)
        require(d,'设备不存在',404)
        validate_action(d,cap,value)
        require(not d['sync'] and not equipment.has_pending_command(c,did),'设备执行中或等待同步',409)
        if source in ('manual','guest'):
            equipment.set_hold(c,did,now()+config()['automation']['holdSeconds'],member_id if source=='guest' else None)
        else:
            require(not equipment.held(d),'手动接管中',409)
            if source=='adaptive' and cap=='power' and value is True and d['type'] in OPPOSITE:
                require(not any(other['furnitureId'] and other['type']==OPPOSITE[d['type']]
                                and other['state']['power'] for other in devices),
                        '另一台湿度设备仍在运行',409)
        equipment.insert_command(c,rid,did,cap,value,source,member_id)
        emit(c,'command.updated',rid)
    return dict(id=rid,status='pending'),launch(finish(did,cap,value,rid,d['fault'],member_id if source=='guest' else None))


async def finish(did,cap,value,rid,fault,guest=None):
    status,reason=await execute(fault)
    with db(write=True) as c:
        if guest is not None:
            try:
                grants.authorize(c,guest,did)
            except Error as exc:
                status,reason='failed',str(exc)
        if status=='success':
            report(c,did,{cap:value})
        elif status=='timeout':
            equipment.mark_unsynced(c,did)
        equipment.finish_command(c,rid,status,reason)
        emit(c,'command.updated',rid)
    if status=='timeout':
        await asyncio.sleep(1)
        with db() as c:
            report(c,did,{})
    return status,reason
