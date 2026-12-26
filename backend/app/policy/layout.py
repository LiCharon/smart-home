from uuid import uuid4
from pydantic import BaseModel, Field, ConfigDict
from typing import Annotated
from ..data import homes, equipment, settings
from ..data.db import require, emit, config, ROOT, load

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


def create_device(c, kind, room, name, fixed=None):
    did = fixed or kind+'-'+uuid4().hex
    capabilities = config()['capabilities'][kind]
    state = {k: (v[-1] if type(v[0])==int else v[0]) if isinstance(v,list) else v
             for k,v in capabilities.items()}
    equipment.create(c,did,kind,room,name,state)
    return did


def save(c, plan):
    new = plan.baseVersion+1
    require(homes.update_walls(c,plan.baseVersion,[w.model_dump() for w in plan.walls]),
            '布局已被其他页面修改。请先导出草稿，再重新加载。',409)
    require(all(w.start!=w.end for w in plan.walls),'墙体长度必须大于零')
    types = {t['id']:t for t in settings.current(c)['furniture']}
    rooms = {r['id'] for r in homes.rooms(c)}
    existing = equipment.device_types(c)
    ids, bound = set(), set()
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
            require(obj.deviceId in existing and existing[obj.deviceId]==kind and
                    obj.deviceId not in bound and not obj.unbound,
                    prefix+'设备不存在、类型不匹配或已重复绑定')
            equipment.assign(c,obj.deviceId,obj.roomId,obj.name)
        elif kind and not obj.unbound:
            obj.deviceId = create_device(c,kind,obj.roomId,obj.name)
        if obj.deviceId:
            bound.add(obj.deviceId)
    homes.replace_items(c,[obj.model_dump() for obj in plan.furniture])
    emit(c,'layout.updated',str(new))
    return homes.read(c)


def demo(c):
    require(homes.read(c)['version']==0,'演示数据只能装入未保存过的空白库',409)
    snapshot=load((ROOT/'model/两室一厅一厨一卫.json').read_text(encoding='utf8'))
    homes.seed_rooms(c,[(r['id'],r['name']) for r in snapshot['rooms']])
    # A user can create rooms before saving the first layout.
    by_name={r['name']:r['id'] for r in homes.rooms(c)}
    room_ids={r['id']:by_name.get(r['name']) for r in snapshot['rooms']}
    require(all(room_ids.values()),'已有房间编号与演示户型冲突',409)
    plan=snapshot['plan']
    items=[]
    for row in plan['furniture']:
        item=Item(**(row | {'roomId':room_ids[row['roomId']],'deviceId':None}))
        # Keep the living room lamp as the initial selection and stable demo control.
        if row.get('deviceId')=='lamp-01':
            item.deviceId=create_device(c,'lamp',item.roomId,item.name,'lamp-01')
            items.insert(0,item)
        else:
            items.append(item)
    saved=save(c,Plan(baseVersion=0,walls=plan['walls'],furniture=items))
    bath={o['typeId']:o['deviceId'] for o in saved['furniture'] if o['roomId']==room_ids['bath']}
    steps=[
        ('lamp','power',True,0),
        ('bath-heater','power',True,0),
        ('bath-heater','mode','暖风',0),
        ('exhaust','power',True,3000),
        ('towel-warmer','power',True,0),
    ]
    settings.save_custom(c,'custom-bath',{
        'name':'洗浴模式','continueOnError':False,
        'steps':[dict(device=bath[kind],capability=cap,value=value,delayMs=delay)
                 for kind,cap,value,delay in steps],
    })
    emit(c,'configuration.updated','custom-bath')
    return saved
