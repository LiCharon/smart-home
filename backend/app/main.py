import asyncio
import os
import secrets
import sqlite3
from contextlib import asynccontextmanager
from typing import Literal
from fastapi import FastAPI, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from pydantic import Field
from .data.db import db, now, load, dump, init, emit, config, Error, require, ROOT
from .policy import scenes, layout
from .policy.layout import Model, Id, Plan, Item
from .control import service

PASSWORD=os.environ.get('HOME_PASSWORD') or secrets.token_urlsafe(10)
DEMO=os.environ.get('HOME_DEMO','0')=='1'


@asynccontextmanager
async def lifespan(app):
    init()
    try:
        yield
    finally:
        for t in list(service.tasks):
            t.cancel()
        await asyncio.gather(*list(service.tasks),return_exceptions=True)


app=FastAPI(lifespan=lifespan,docs_url=None,redoc_url=None,openapi_url=None)


def authenticated(request):
    with db() as c:
        return bool(c.execute('SELECT 1 FROM sessions WHERE token=? AND expires>?',
                              (request.cookies.get('session'),now())).fetchone())


def same_origin(request):
    scheme='https' if request.url.scheme in ('https','wss') else 'http'
    return request.headers.get('origin') in (None,scheme+'://'+request.headers['host'])


def fail(message,status):
    return JSONResponse(dict(code=status,message=message),status_code=status)


@app.middleware('http')
async def guard(req:Request,call_next):
    path=req.url.path
    if path.startswith('/api/'):
        if req.method!='GET' and not same_origin(req):
            return fail('来源不受信任',403)
        if path not in ('/api/health','/api/session') and not authenticated(req):
            return fail('请重新登录',401)
    return await call_next(req)


@app.exception_handler(Error)
async def problem(_,exc):
    return fail(str(exc),exc.status)


@app.exception_handler(sqlite3.IntegrityError)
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
    password:str


@app.post('/api/session')
async def login(body:Login,response:Response):
    require(secrets.compare_digest(body.password.encode(),PASSWORD.encode()),'口令错误',401)
    token=secrets.token_urlsafe()
    with db() as c:
        c.execute('INSERT INTO sessions VALUES(?,?)',(token,now()+43200))
    response.set_cookie('session',token,httponly=True,samesite='strict',max_age=43200)
    return {'ok':True}


@app.get('/api/session')
async def session(req:Request):
    return {'ok':authenticated(req),'demo':DEMO}


@app.delete('/api/session')
async def logout(req:Request,response:Response):
    with db() as c:
        c.execute('DELETE FROM sessions WHERE token=?',(req.cookies.get('session'),))
    response.delete_cookie('session')
    return {'ok':True}


@app.get('/api/rooms')
async def rooms():
    with db() as c:
        return [dict(r) for r in c.execute('SELECT * FROM rooms')]


class Room(Model):
    id:Id
    name:str=Field(min_length=1,max_length=30)


@app.post('/api/rooms')
async def room(body:Room):
    with db() as c:
        c.execute('INSERT INTO rooms VALUES(?,?)',(body.id,body.name))
    return body


@app.get('/api/furniture-types')
async def types():
    return config()


@app.get('/api/floor-plan')
async def get_plan():
    with db() as c:
        return layout.read(c)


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


def cursor(c):
    return c.execute('SELECT COALESCE(MAX(id),0) FROM events').fetchone()[0]


@app.get('/api/devices')
async def devices():
    with db() as c:
        return dict(devices=service.devices(c),eventId=cursor(c),
                    commands=[dict(r) for r in c.execute('SELECT * FROM commands ORDER BY time DESC LIMIT 40')],
                    environment=scenes.latest(c),rule=dict(c.execute('SELECT * FROM automation_rules').fetchone()))


@app.delete('/api/devices/{did}')
async def delete_device(did:str):
    with db() as c:
        require(not c.execute('SELECT 1 FROM furniture WHERE device=?',(did,)).fetchone(),'请先解除家具绑定',409)
        require(not c.execute("SELECT 1 FROM commands WHERE device=? AND status='pending'",(did,)).fetchone()
                and not c.execute("SELECT 1 FROM scene_actions WHERE device=? AND status='pending'",(did,)).fetchone(),
                '设备正在执行动作',409)
        require(c.execute('DELETE FROM devices WHERE id=?',(did,)).rowcount,'未找到设备',404)
        emit(c,'state.updated',did)
    return {'ok':True}


class Command(Model):
    capability:Id
    value:bool|int|str
    requestId:Id


@app.post('/api/devices/{did}/commands',status_code=202)
async def command(did:str,body:Command):
    return service.submit(did,body.capability,body.value,body.requestId)[0]


@app.get('/api/commands/{rid}')
async def result(rid:str):
    with db() as c:
        r=c.execute('SELECT * FROM commands WHERE id=?',(rid,)).fetchone()
        require(r,'命令不存在',404)
        return dict(r)


@app.get('/api/devices/{did}/state-logs')
async def logs(did:str,capability:str='',start:float=0,end:float=1e12,page:int=1):
    require(1<=page<=100000 and start<=end,'非法查询范围')
    with db() as c:
        rows=c.execute("""SELECT * FROM device_state_logs WHERE device=? AND (capability=? OR ?='')
            AND time BETWEEN ? AND ? ORDER BY id DESC LIMIT 100 OFFSET ?""",
            (did,capability,capability,start,end,(page-1)*100))
        return [dict(r)|{'value':load(r['value'])} for r in rows][::-1]


@app.post('/api/devices/{did}/simulation')
async def fault(did:str,mode:Literal['normal','offline','reject','timeout','release']):
    require(DEMO,'演示模式未启用',403)
    with db() as c:
        if mode=='release':
            c.execute('UPDATE devices SET hold=0 WHERE id=?',(did,))
        else:
            c.execute('UPDATE devices SET fault=? WHERE id=?',(mode,did))
        emit(c,'state.updated',did)
    return {'ok':True}


class Environment(Model):
    season:Literal['春季','夏季','秋季','冬季']
    indoor:float=Field(ge=-30,le=60)
    outdoor:float=Field(ge=-60,le=70)
    humidity:float=Field(ge=0,le=100)
    lux:float=Field(ge=0,le=200000)
    online:bool


@app.get('/api/env/latest')
async def env():
    with db() as c:
        return scenes.latest(c)


@app.post('/api/env/latest')
async def sample_env(body:Environment):
    with db() as c:
        c.execute('INSERT INTO environment_logs(value,time) VALUES(?,?)',(dump(body.model_dump()),now()))
        for d in service.devices(c):
            if d['type']=='sensor' and body.online and d['online']:
                service.report(c,d['id'],{'humidity':body.humidity,'indoor':body.indoor})
        emit(c,'environment.updated','home')
    scenes.auto()
    return await env()


@app.put('/api/automation')
async def automation(enabled:bool):
    with db() as c:
        c.execute('UPDATE automation_rules SET enabled=?,reason=?',(enabled,'已启用' if enabled else '已暂停'))
        emit(c,'automation.updated','adaptive')
    scenes.auto()
    return {'enabled':enabled}


@app.get('/api/scenes')
async def scene_list():
    return config()['scenes']


class Trigger(Model):
    requestId:Id


@app.post('/api/scenes/{key}/runs',status_code=202)
async def trigger(key:str,body:Trigger):
    return {'runId':scenes.start(key,body.requestId)}


@app.get('/api/scene-runs')
async def runs():
    with db() as c:
        return [dict(r) for r in c.execute('SELECT * FROM scene_runs ORDER BY time DESC LIMIT 20')]


@app.get('/api/scene-runs/{rid}')
async def run_info(rid:str):
    with db() as c:
        run=c.execute('SELECT * FROM scene_runs WHERE id=?',(rid,)).fetchone()
        require(run,'未找到执行记录',404)
        return dict(run)|{'actions':[dict(r) for r in c.execute('SELECT * FROM scene_actions WHERE run=? ORDER BY position',(rid,))]}


@app.websocket('/ws/state')
async def stream(ws:WebSocket):
    if not authenticated(ws) or not same_origin(ws):
        return await ws.close(code=1008)
    await ws.accept()
    last=-1
    ticks=0
    try:
        while True:
            with db() as c:
                high=cursor(c)
                rows=c.execute('SELECT * FROM events WHERE id>? ORDER BY id',(last,)).fetchall() if 0<=last<high else []
            if last<0 or ticks%50==0:
                if not authenticated(ws):
                    return await ws.close(code=1008)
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
