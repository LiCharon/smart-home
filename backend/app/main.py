import asyncio
import os
import secrets
from contextlib import asynccontextmanager
from typing import Literal
from fastapi import FastAPI, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from pydantic import Field
from .data import homes, equipment, members, settings, house_controls, automation as rules
from .data.db import (db, now, init, emit, config, Error, require, ROOT, IntegrityError,
                      cursor, events_since)
from .policy import scenes, layout, access
from .policy.layout import Model, Id, Plan, Item, Length
from .control import bootstrap, service, house_controls as house_control_service

DEMO=os.environ.get('HOME_DEMO','0')=='1'
SESSION_SECONDS = 43200


@asynccontextmanager
async def lifespan(app):
    init()
    bootstrap.seed_accounts()
    house_control_service.provision()
    service.launch(scenes.watch_takeovers())
    try:
        yield
    finally:
        for t in list(service.tasks):
            t.cancel()
        await asyncio.gather(*list(service.tasks),return_exceptions=True)


app=FastAPI(lifespan=lifespan,docs_url=None,redoc_url=None,openapi_url=None)


def authenticated(request):
    with db() as c:
        return members.session_member(c,request.cookies.get('session'))


def same_origin(request):
    scheme='https' if request.url.scheme in ('https','wss') else 'http'
    return request.headers.get('origin') in (None,scheme+'://'+request.headers['host'])


def fail(message,status):
    return JSONResponse(dict(code=status,message=message),status_code=status,
                        headers={'Cache-Control':'no-store'})


@app.middleware('http')
async def guard(req:Request,call_next):
    path=req.url.path
    if not path.startswith('/api/'):
        return await call_next(req)
    read = req.method in ('GET', 'HEAD')
    if not read and not same_origin(req):
        return fail('来源不受信任',403)
    if path in ('/api/health','/api/session'):
        response = await call_next(req)
    else:
        req.state.member = member = authenticated(req)
        if not member:
            return fail('请重新登录',401)
        allowed = access.allowed(member['role'], req.method, path)
        if not read:
            with db(write=True) as c:
                audit_id = members.audit_start(c, member['id'], req.method, path)
        response = await call_next(req) if allowed else fail('当前角色无权执行此操作',403)
        if not read:
            with db(write=True) as c:
                members.audit_finish(c, audit_id, response.status_code)
    response.headers['Cache-Control'] = 'no-store'
    return response


@app.exception_handler(Error)
async def problem(_,exc):
    return fail(str(exc),exc.status)


@app.exception_handler(IntegrityError)
async def conflict(_,exc):
    return fail('存在重名或关联冲突',409)


@app.exception_handler(RequestValidationError)
async def invalid(_,exc):
    err=exc.errors()[0]
    return fail('参数不合法 · '+'.'.join(map(str,err['loc']))+' '+err['msg'],422)


@app.get('/api/health')
async def health():
    return {'ready':True}


class Login(Model):
    username: str = Field(pattern=r'^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$')
    password: str = Field(min_length=1, max_length=256)


class Password(Model):
    password: str = Field(min_length=8, max_length=256)


class NewMember(Password):
    username: str = Field(pattern=r'^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$')
    role: access.Role


class MemberAccess(Model):
    role: access.Role
    active: bool


@app.post('/api/session')
async def login(body:Login,req:Request,response:Response):
    with db() as c:
        account = members.find(c, body.username)
    stored = account['password_hash'] if account else None
    verified = await run_in_threadpool(access.verify, body.password, stored)
    require(verified and account and account['active'], '账号或密码错误',401)
    token = secrets.token_urlsafe()
    with db(write=True) as c:
        account = members.get(c, account['id'])
        require(account['active'] and account['password_hash'] == stored, '账号或密码错误',401)
        members.remove_session(c, req.cookies.get('session'))
        members.add_session(c, token, now()+SESSION_SECONDS, account['id'])
    response.set_cookie('session', token, httponly=True, samesite='strict',
                        secure=req.url.scheme == 'https', max_age=SESSION_SECONDS)
    return {'ok':True, 'demo':DEMO, 'member':members.public(account)}


@app.get('/api/session')
async def session(req:Request):
    member = authenticated(req)
    return {'ok':bool(member), 'demo':DEMO, 'member':member}


@app.delete('/api/session')
async def logout(req:Request,response:Response):
    with db() as c:
        members.remove_session(c,req.cookies.get('session'))
    response.delete_cookie('session')
    return {'ok':True}


@app.get('/api/members')
async def list_members():
    with db() as c:
        return members.all_members(c)


@app.post('/api/members',status_code=201)
async def create_member(body:NewMember,req:Request):
    digest = await run_in_threadpool(access.password_hash, body.password)
    with db(write=True) as c:
        actor = members.session_member(c, req.cookies.get('session'))
        require(actor and actor['role'] == 'admin', '管理员会话已失效', 401)
        return members.create(c, body.username, digest, body.role)


@app.patch('/api/members/{member_id}')
async def edit_member(member_id:int,body:MemberAccess):
    with db(write=True) as c:
        return members.update(c, member_id, body.role, body.active)


@app.put('/api/members/{member_id}/password')
async def reset_member_password(member_id:int,body:Password,req:Request):
    digest = await run_in_threadpool(access.password_hash, body.password)
    with db(write=True) as c:
        actor = members.session_member(c, req.cookies.get('session'))
        require(actor and actor['role'] == 'admin', '管理员会话已失效', 401)
        members.reset(c, member_id, digest)
    return {'ok':True}


@app.get('/api/audit')
async def audit():
    with db() as c:
        return members.audit_recent(c)


@app.get('/api/rooms')
async def rooms():
    with db() as c:
        return homes.rooms(c)


class Room(Model):
    id:Id
    name:str=Field(min_length=1,max_length=30)


@app.post('/api/rooms')
async def room(body:Room):
    with db() as c:
        homes.add_room(c,body.id,body.name)
    return body


@app.get('/api/furniture-types')
async def types():
    with db() as c:
        return settings.current(c)


class TemplateUpdate(Model):
    name: str = Field(min_length=1, max_length=60)
    width: Length
    height: Length


@app.put('/api/furniture-types/{key}')
async def update_template(key:Id,body:TemplateUpdate):
    with db(write=True) as c:
        updated = settings.save(c, 'template', key, body.model_dump())
        emit(c, 'configuration.updated', key)
        return updated


@app.get('/api/floor-plan')
async def get_plan():
    with db() as c:
        return homes.read(c)


@app.put('/api/floor-plan')
async def save_plan(body:Plan):
    with db() as c:
        return layout.save(c,body)


@app.post('/api/demo')
async def sample():
    require(DEMO,'演示模式未启用',403)
    with db() as c:
        return layout.demo(c)


@app.get('/api/furniture')
async def furniture(roomId:str='',category:str='',q:str=''):
    items=(await get_plan())['furniture']
    return [f for f in items if (not roomId or f['roomId']==roomId)
            and (not category or f['typeId']==category) and q.lower() in f['name'].lower()]


@app.get('/api/furniture/export')
async def export():
    return {'formatVersion':1,'furniture':await furniture()}


class Batch(Model):
    baseVersion:int
    formatVersion:Literal[1]
    furniture:list[Item]


async def replace_items(version,items):
    plan=await get_plan()
    return await save_plan(Plan(baseVersion=version,walls=plan['walls'],furniture=items))


@app.post('/api/furniture/import')
async def batch(body:Batch):
    require(body.furniture,'导入列表不能为空')
    return await replace_items(body.baseVersion,await furniture()+body.furniture)


@app.post('/api/furniture')
async def add(body:Item,baseVersion:int):
    return await replace_items(baseVersion,await furniture()+[body])


@app.put('/api/furniture/{fid}')
async def change(fid:str,body:Item,baseVersion:int):
    items=await furniture()
    require(fid==body.id and any(x['id']==fid for x in items),'物品编号无效')
    return await replace_items(baseVersion,[body if x['id']==fid else x for x in items])


@app.delete('/api/furniture/{fid}')
async def remove(fid:str,baseVersion:int):
    items=await furniture()
    require(any(x['id']==fid for x in items),'物品不存在',404)
    return await replace_items(baseVersion,[x for x in items if x['id']!=fid])


@app.get('/api/devices')
async def devices():
    with db() as c:
        return dict(devices=equipment.devices(c),eventId=cursor(c),
                    commands=equipment.recent_commands(c),
                    environment=rules.latest(c),rule=rules.rule(c),controls=house_controls.state(c))


@app.get('/api/house-controls')
async def house_control_status():
    with db() as c:
        return house_controls.state(c)


class HouseControl(Model):
    enabled: bool
    password: str = Field(pattern=r'^[0-9]{8}$')


@app.put('/api/house-controls/{key}')
async def change_house_control(key:Literal['door','breaker'],body:HouseControl,req:Request):
    return house_control_service.change(key,body.enabled,body.password,req.cookies.get('session'))


@app.delete('/api/devices/{did}')
async def delete_device(did:str):
    with db() as c:
        require(not homes.is_bound(c,did),'请先解除家具绑定',409)
        require(not equipment.has_pending_command(c,did) and not rules.has_pending_action(c,did),
                '设备正在执行动作',409)
        require(equipment.remove(c,did),'未找到设备',404)
        emit(c,'state.updated',did)
    return {'ok':True}


class Command(Model):
    capability:Id
    value:bool|int|str
    requestId:Id


@app.post('/api/devices/{did}/commands',status_code=202)
async def command(did:str,body:Command,req:Request):
    return service.submit(did,body.capability,body.value,body.requestId,
                          member_id=req.state.member['id'])[0]


@app.get('/api/commands/{rid}')
async def result(rid:str):
    with db() as c:
        r=equipment.command(c,rid)
        require(r,'命令不存在',404)
        return dict(r)


@app.get('/api/devices/{did}/state-logs')
async def logs(did:str,capability:str='',start:float=0,end:float=1e12,page:int=1):
    require(1<=page<=100000 and start<=end,'非法查询范围')
    with db() as c:
        return equipment.history(c,did,capability,start,end,page)


@app.post('/api/devices/{did}/simulation')
async def fault(did:str,mode:Literal['normal','offline','reject','timeout','release']):
    require(DEMO,'演示模式未启用',403)
    if mode=='release':
        return await release(did)
    with db() as c:
        equipment.set_fault(c,did,mode)
        emit(c,'state.updated',did)
    return {'ok':True}


@app.post('/api/devices/{did}/takeover')
async def pin_takeover(did:str):
    with db(write=True) as c:
        kind=equipment.device_types(c).get(did)
        require(kind, '设备不存在',404)
        require(any(cap is not None for cap in config()['capabilities'][kind].values()),
                '该设备只提供状态读数',422)
        equipment.pin_hold(c,did)
        emit(c,'state.updated',did)
    return {'ok':True}


@app.post('/api/devices/{did}/release')
async def release(did:str):
    with db(write=True) as c:
        require(equipment.end_hold(c,did), '设备不存在',404)
        emit(c,'state.updated',did)
    return {'ok':True}


@app.get('/api/guest/devices')
async def guest_devices():
    with db() as c:
        return [
            {key: d[key] for key in ('id','name','type','online','sync','state','updated')}
            for d in equipment.devices(c) if d['furnitureId']
        ]


class Environment(Model):
    season:Literal['春季','夏季','秋季','冬季']
    indoor:float=Field(ge=-30,le=60)
    outdoor:float=Field(ge=-60,le=70)
    humidity:float=Field(ge=0,le=100)
    lux:float=Field(ge=0,le=200000)
    online:bool
    occupied:bool | None = None


@app.get('/api/env/latest')
async def env():
    with db() as c:
        return rules.latest(c)


@app.post('/api/env/latest')
async def sample_env(body:Environment):
    with db() as c:
        rules.sample(c,body.model_dump())
        for d in equipment.devices(c):
            if d['type']=='sensor' and body.online and d['online']:
                service.report(c,d['id'],{'humidity':body.humidity,'indoor':body.indoor})
        emit(c,'environment.updated','home')
    scenes.auto()
    return await env()


@app.put('/api/automation')
async def automation(enabled:bool):
    with db() as c:
        rules.set_enabled(c,enabled,'已启用' if enabled else '已暂停')
        emit(c,'automation.updated','adaptive')
    scenes.auto()
    return {'enabled':enabled}


@app.get('/api/scenes')
async def scene_list():
    with db() as c:
        return settings.current(c)['scenes']


class SceneUpdate(Model):
    name: str = Field(min_length=1,max_length=60)
    room: str | None = Field(default=None,max_length=30)
    opening: int = Field(ge=0,le=100)
    brightness: int = Field(default=1,ge=1,le=100)
    colorTemp: int | None = Field(default=None,ge=2700,le=6500)
    delayMs: int = Field(ge=0,le=10000)
    continueOnError: bool


@app.put('/api/scenes/{key}')
async def update_scene(key:Id,body:SceneUpdate):
    with db(write=True) as c:
        require(key in config()['scenes'],'未知预设场景',404)
        require(key!='away' or body.room is None,'离家适用于全屋')
        default_room = config()['scenes'].get(key, {}).get('room')
        require(body.room in (None, default_room) or any(r['name']==body.room for r in homes.rooms(c)),
                '场景房间不存在')
        values = body.model_dump(exclude={'colorTemp'} if body.colorTemp is None else set())
        updated = settings.save(c, 'scene', key, values)
        emit(c, 'configuration.updated', key)
        return updated


class SceneStep(Model):
    device: Id
    capability: Id
    value: bool | int | str
    delayMs: int = Field(ge=0,le=10000)


class CustomScene(Model):
    name: str = Field(min_length=1,max_length=60)
    continueOnError: bool
    steps: list[SceneStep] = Field(min_length=1,max_length=32)


@app.put('/api/custom-scenes/{key}')
async def save_custom_scene(key:Id,body:CustomScene):
    require(key.startswith('custom-'),'自定义场景编号无效')
    require(body.steps[0].delayMs==0,'首个动作无需等待')
    values=body.model_dump()
    with db(write=True) as c:
        require(all(k==key or v['name']!=body.name for k,v in settings.current(c)['scenes'].items()),'场景名称重复',409)
        scenes.custom_actions(c,values)
        settings.save_custom(c,key,values)
        emit(c,'configuration.updated',key)
        return values


@app.delete('/api/custom-scenes/{key}')
async def delete_custom_scene(key:Id):
    with db(write=True) as c:
        require(key.startswith('custom-') and key in settings.current(c)['scenes'],'未知自定义场景',404)
        settings.delete_custom(c,key)
        emit(c,'configuration.updated',key)
        return {'ok':True}


class Trigger(Model):
    requestId:Id


@app.post('/api/scenes/{key}/runs',status_code=202)
async def trigger(key:str,body:Trigger,req:Request):
    require(key!='adaptive','未知场景',404)
    return {'runId':scenes.start(key,body.requestId,req.state.member['id'])}


@app.get('/api/scene-runs')
async def runs():
    with db() as c:
        return rules.recent_runs(c)


@app.get('/api/scene-runs/{rid}')
async def run_info(rid:str):
    with db() as c:
        run=rules.get_run(c,rid)
        require(run,'未找到执行记录',404)
        return run|{'actions':rules.actions(c,rid)}


@app.websocket('/ws/state')
async def stream(ws:WebSocket):
    member = authenticated(ws)
    if not member or member['role']=='guest' or not same_origin(ws):
        return await ws.close(code=1008)
    await ws.accept()
    last=-1
    ticks=0
    try:
        while True:
            with db() as c:
                member = members.session_member(c, ws.cookies.get('session'))
                high=cursor(c)
                rows=events_since(c,last) if 0<=last<high else []
            if not member or member['role']=='guest':
                return await ws.close(code=1008)
            if last<0 or ticks%50==0:
                await ws.send_json(dict(type='snapshot',eventId=high))
            for r in rows:
                await ws.send_json(dict(r)|{'eventId':r['id']})
            last=high
            ticks+=1
            await asyncio.sleep(.1)
    except (WebSocketDisconnect,OSError):
        pass


if (ROOT/'frontend/dist').is_dir():
    app.mount('/',StaticFiles(directory=ROOT/'frontend/dist',html=True))
