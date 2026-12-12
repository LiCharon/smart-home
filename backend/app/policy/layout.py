from uuid import uuid4
from pydantic import BaseModel, Field, ConfigDict
from typing import Annotated
from ..data.db import dump, load, now, require, emit, config

Id = Annotated[str,Field(pattern=r'^[a-zA-Z0-9_-]{1,80}$')]
Length = Annotated[float,Field(gt=0,le=50)]
Coord = Annotated[float,Field(ge=0,le=50)]
Point = Annotated[list[Coord],Field(min_length=2,max_length=2)]


class Model(BaseModel):
    model_config = ConfigDict(extra='forbid',str_strip_whitespace=True,allow_inf_nan=False,strict=True)


class Wall(Model):
    start: Point
    end: Point


class Item(Model):
    id: Id
    typeId: Id
    roomId: Id
    name: str | None = Field(default=None,min_length=1,max_length=60)
    x: Coord
    y: Coord
    rotation: float = 0
    width: Length | None = None
    height: Length | None = None
    deviceId: Id | None = None
    unbound: bool = False


class Plan(Model):
    baseVersion: int = Field(ge=0)
    walls: list[Wall] = Field(max_length=500)
    furniture: list[Item] = Field(max_length=500)


def read(c):
    r = c.execute('SELECT * FROM floor_plans').fetchone()
    return dict(version=r['version'], walls=load(r['walls']),
                furniture=[load(row['data']) for row in c.execute('SELECT data FROM furniture')])


def create_device(c, kind, room, name, fixed=None):
    did = fixed or kind+'-'+uuid4().hex
    capabilities = config()['capabilities'][kind]
    state = {k: (v[-1] if type(v[0])==int else v[0]) if isinstance(v,list) else v
             for k,v in capabilities.items()}
    c.execute('INSERT INTO devices(id,type,room,name) VALUES(?,?,?,?)',(did,kind,room,name))
    c.execute('INSERT INTO device_states VALUES(?,?,1,?,0)',(did,dump(state),now()))
    return did


def save(c, plan):
    new = plan.baseVersion+1
    require(c.execute('UPDATE floor_plans SET walls=?,version=? WHERE version=?',
                      (dump([w.model_dump() for w in plan.walls]),new,plan.baseVersion)).rowcount,
            '布局已被其他页面修改。请先导出草稿，再重新加载。',409)
    require(all(w.start!=w.end for w in plan.walls),'墙体长度必须大于零')
    types = {t['id']:t for t in config()['furniture']}
    rooms = {r[0] for r in c.execute('SELECT id FROM rooms')}
    ids, bound = set(), set()
    c.execute('DELETE FROM furniture')
    for i, obj in enumerate(plan.furniture,1):
        prefix = f'第 {i} 项 · '
        require(obj.id not in ids and obj.typeId in types and obj.roomId in rooms,prefix+'编号重复或房间、类型无效')
        ids.add(obj.id)
        t = types[obj.typeId]
        obj.name = obj.name or t['name']
        obj.width = obj.width or t['width']
        obj.height = obj.height or t['height']
        obj.rotation %= 360
        kind = t.get('deviceType')
        if obj.deviceId:
            row = c.execute('SELECT * FROM devices WHERE id=?',(obj.deviceId,)).fetchone()
            require(row and row['type']==kind and row['id'] not in bound and not obj.unbound,
                    prefix+'设备不存在、类型不匹配或已重复绑定')
            c.execute('UPDATE devices SET room=?,name=? WHERE id=?',(obj.roomId,obj.name,obj.deviceId))
        elif kind and not obj.unbound:
            obj.deviceId = create_device(c,kind,obj.roomId,obj.name)
        if obj.deviceId:
            bound.add(obj.deviceId)
        c.execute('INSERT INTO furniture VALUES(?,?,?,?,?)',
                  (obj.id,obj.roomId,obj.typeId,obj.deviceId,dump(obj.model_dump())))
    emit(c,'layout.updated',str(new))
    return read(c)


def demo(c):
    require(read(c)['version']==0,'演示数据只能装入未保存过的空白库',409)
    for key,name in [('master','主卧'),('second','次卧'),('kitchen','厨房'),('bath','卫生间')]:
        c.execute('INSERT OR IGNORE INTO rooms VALUES(?,?)',(key,name))
    walls = [(0,0,10,0),(10,0,10,8.5),(10,8.5,0,8.5),(0,8.5,0,0),
             (6,0,6,3),(6,4,6,7),(6,8,6,8.5),(6,4.3,10,4.3),
             (0,5.5,1,5.5),(2,5.5,4,5.5),(5,5.5,6,5.5),(3,5.5,3,8.5)]
    living='living-room'
    entries=[('lamp',2,2,living),('sofa',2.8,.8,living),('table',2.8,2.75,living),
             ('chair',5,2.8,living),('tv',.35,3,living),('ac',4.9,.24,living),
             ('plant',.7,.7,living),('curtain',2.8,5.35,living),('sensor',4.6,4.5,living),
             ('bed',8,1.6,'master'),('lamp',8,3.4,'master'),('ac',8,.25,'master'),
             ('curtain',8,4.15,'master'),('bed',8,6,'second'),('lamp',8,7.7,'second'),
             ('table',1.4,7,'kitchen'),('lamp',4.6,7,'bath')]
    items=[]
    for i,(kind,x,y,room) in enumerate(entries,1):
        did=create_device(c,'lamp',living,'客厅灯','lamp-01') if i==1 else None
        items.append(Item(id=f'furniture-{i:02}',typeId=kind,x=x,y=y,roomId=room,
                          name='客厅灯' if i==1 else None,deviceId=did))
    return save(c,Plan(baseVersion=0,walls=[Wall(start=[a,b],end=[x,y]) for a,b,x,y in walls],furniture=items))
