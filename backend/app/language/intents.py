"""Resolve language-control intents against the current household."""
import re
import unicodedata
from dataclasses import dataclass

from pydantic import Field

from ..data import equipment, homes, house_controls
from ..data.db import Error, config, db, require
from ..policy.layout import Id, Model


ALIASES = {
    'lamp': ('吊灯', '台灯', '落地灯', '镜前灯', '灯光', '照明', '灯具', '灯'),
    'washer': ('智能洗衣机', '洗衣机'),
    'purifier': ('空气净化器', '净化器'),
    'smart-tv': ('智能电视', '电视机', '电视'),
    'humidifier': ('加湿器', '加湿机'),
    'dehumidifier': ('除湿器', '除湿机'),
    'fridge': ('电冰箱', '冰箱'),
    'water-heater': ('电热水器', '热水器'),
    'bath-heater': ('暖风浴霸', '浴霸'),
    'exhaust': ('排气扇', '换气扇'),
    'towel-warmer': ('电热毛巾架', '毛巾架'),
    'smart-toilet': ('智能马桶', '马桶'),
    'ac': ('空调',),
    'curtain': ('窗帘',),
}
OPERATIONS = {
    **dict.fromkeys(('washer', 'purifier', 'smart-tv', 'humidifier', 'dehumidifier',
                     'fridge', 'towel-warmer'), ('power',)),
    'water-heater': ('power', 'temperature'),
    'bath-heater': ('power', 'mode'),
    'exhaust': ('power', 'fan'),
    'smart-toilet': ('power', 'mode'),
    'lamp': ('power', 'brightness', 'colorTemp'),
    'ac': ('power', 'temperature', 'mode', 'fan'),
    'curtain': ('opening',),
}
LABELS = {
    'power': ('电源', ''), 'brightness': ('亮度', '%'),
    'colorTemp': ('色温', ' K'), 'temperature': ('设定温度', ' °C'),
    'mode': ('模式', ''), 'fan': ('风速', ''), 'opening': ('窗帘开度', '%'),
}


class Instruction(Model):
    selection: Id | None = None
    localOnly: bool = False
    text: str = Field(min_length=1, max_length=200)


class Intent(Model):
    room: str = Field(min_length=1, max_length=60)
    device: Id
    action: Id
    parameter: bool | int | str


@dataclass(frozen=True)
class Device:
    id: str
    binding: str
    room: str
    room_id: str
    name: str
    kind: str


def catalog():
    rules = config()['capabilities']
    with db() as connection:
        require(house_controls.powered(connection), '总闸已断电，请先恢复供电', 409)
        rooms = {room['id']: room['name'] for room in homes.rooms(connection)}
        devices = [
            Device(row['id'], row['furnitureId'], rooms[row['room']], row['room'], row['name'], row['type'])
            for row in equipment.devices(connection) if row['furnitureId'] and row['type'] in OPERATIONS
        ]
    return rooms, devices, rules


def normalize(text):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', text).casefold())


def candidates(text, rooms, devices):
    room_names = {normalize(name) for name in rooms.values() if normalize(name) and normalize(name) in text}
    room_names = {name for name in room_names if not any(name != other and name in other for other in room_names)}
    require(len(room_names) <= 1, '每次只控制一台设备，请只指定一个房间')
    pool = [d for d in devices if not room_names or normalize(d.room) in room_names]
    clause = text
    for room in room_names:
        clause = clause.replace(room, '')
    kinds = {kind for kind, aliases in ALIASES.items() if any(alias in clause for alias in aliases)}
    require(len(kinds) <= 1, '每次只控制一台设备，请写明一个设备名称')
    if kinds:
        pool = [d for d in pool if d.kind in kinds]
    # A generic phrase such as 客厅灯 must not silently pick one of several lights.
    names = []
    for d in pool:
        name = normalize(d.name)
        room = normalize(d.room)
        short = name.removeprefix(room)
        generic = ('灯', '灯光', '照明', '灯具') if d.kind == 'lamp' else ALIASES[d.kind]
        if name and name in text and short not in generic:
            names.append(d)
    if 'lamp' in kinds:
        specific = next((s for s in ('落地灯', '镜前灯', '台灯', '吊灯') if s in clause), None)
        if specific:
            pool = [d for d in pool if specific in normalize(d.name)]
            names = [d for d in names if d in pool]
    require(names or kinds, '请写明已绑定的可控设备，如客厅灯、空调或加湿器')
    if names:
        pool = [d for d in names if not any(normalize(d.name) != normalize(e.name)
                and normalize(d.name) in normalize(e.name) for e in names)]
    require(pool, '找不到匹配的已绑定设备，请检查房间和设备名称')
    return pool


def value_allowed(value, rule):
    if type(rule) is bool:
        return type(value) is bool
    if isinstance(rule, list) and rule:
        if type(rule[0]) is int:
            return type(value) is int and rule[0] <= value <= rule[1]
        return type(value) is str and value in rule
    return False


def validate(intent, devices, rules):
    device = next((d for d in devices if d.id == intent.device and d.room == intent.room), None)
    require(device is not None, '解析的房间或设备与当前户型不符')
    require(sum(d.kind == device.kind for d in devices) == 1, '匹配到多台同类设备，请写明房间和设备名称')
    require(intent.action in OPERATIONS[device.kind], '该设备不支持这项语句控制操作')
    require(value_allowed(intent.parameter, rules.get(device.kind, {}).get(intent.action)),
            '参数超出设备能力范围，请检查单位或数值')
    return device


def is_query(text):
    if re.search(r'亮着|开着|关着|开了没|关了没|有没有|几度|请问|查一下', text):
        return True
    return bool(re.search(r'[吗呢?][。!?]*$', text) and
                not re.search(r'能不能|能否|能帮|能把|可以|可否|请帮|麻烦|好吗|行吗', text))


def matches_request(text, device, intent):
    """Check explicit constraints even when the complete offline grammar didn't match."""
    text = text.replace(normalize(device.name), '').replace(normalize(device.room), '')
    action, value = intent.action, intent.parameter
    directions = re.findall(r'打开|开启|开机|关掉|关闭|关机|拉开|拉上|开(?!度)|关', text)
    if len(directions) > 1:
        return False
    if directions:
        opening = directions[0] in ('打开', '开启', '开机', '拉开', '开')
        if device.kind != 'curtain':
            return action == 'power' and value is opening and not re.search(r'\d|百分之|亮度|色温|温度', text)
        if not re.search(r'\d|百分之|一半', text):
            return value == (100 if opening else 0)

    for label, expected in (('亮度', 'brightness'), ('色温', 'colorTemp'), ('温度', 'temperature'),
                            ('风速', 'fan'), ('模式', 'mode'), ('开度', 'opening')):
        if label in text and action != expected:
            return False
    if '%' in text or '百分之' in text:
        if action != ('opening' if device.kind == 'curtain' else 'brightness'):
            return False
    if '一半' in text:
        return value == 50 and action in ('opening', 'brightness')
    numbers = re.findall(r'[+-]?\d+(?:\.\d+)?', text)
    if numbers:
        return numbers == [str(value)]
    spoken_numbers = re.findall(r'[零一二三四五六七八九十百千点两]+(?=度|摄氏度)|百分之[零一二三四五六七八九十百千点两]+', text)
    if spoken_numbers:
        if type(value) is not int or not 0 <= value <= 100:
            return False
        digits = '零一二三四五六七八九'
        tens, ones = divmod(value, 10)
        spoken = '一百' if value == 100 else (
            (digits[tens] if tens > 1 else '') + ('十' if tens else '') +
            (digits[ones] if ones or not tens else ''))
        return spoken_numbers == [('百分之' if '百分之' in text else '') + spoken]
    return True


def keyword_intent(text, pool):
    require(len(pool) == 1, '请补充房间和设备名称，每次只控制一台设备')
    device = pool[0]
    room = normalize(device.room)
    aliases = ALIASES[device.kind]
    # Match 客厅灯光 before 客厅灯 so the final 光 isn't left in the action.
    labels = {normalize(device.name), room, *aliases, *(room + alias for alias in aliases)}
    for label in sorted(labels, key=len, reverse=True):
        text = text.replace(label, '')
    text = text.replace('的', '').strip('，,')
    text = re.sub(r'^(?:请|帮我|帮忙|麻烦|把|将|能不能|能否|能|可以)+', '', text)
    text = re.sub(r'[哈吧呀吗。.!！?？]+$', '', text).strip('，,')
    action, value = keyword_action(text, device.kind)
    return Intent(room=device.room, device=device.id, action=action, parameter=value)


def keyword_action(text, kind):
    on = text in ('开', '打开', '开启', '开机', '拉开', '全开', '打开一下', '开一下')
    off = text in ('关', '关闭', '关掉', '关机', '拉上', '合上', '拉合', '全关', '关一下')
    if on or off:
        return ('opening', 100 if on else 0) if kind == 'curtain' else ('power', on)
    if kind == 'curtain' and text in ('半开', '开一半', '打开一半', '拉到一半', '打开到一半', '关一半'):
        return 'opening', 50
    patterns = {
        'lamp': (
            ('brightness', r'(?:亮度(?:调到|设为|到|为)?|调亮到|调暗到|(?:调到|调成|设为))([0-9]{1,4})%'),
            ('colorTemp', r'(?:色温(?:调到|设为|到|为)?|(?:调到|调成|设为))([0-9]{1,4})k'),
        ),
        'ac': (('temperature', r'(?:温度)?(?:调到|调成|设到|设为|设成|调至|设定为|到|为)([0-9]{1,4})(?:度|摄氏度|°c)?'),),
        'curtain': (('opening', r'(?:开度(?:调到|设为|到|为)?|打开到|开到|拉到|调到|设为)([0-9]{1,4})%'),),
    }
    patterns['water-heater'] = patterns['ac']
    for action, pattern in patterns.get(kind, ()):
        match = re.fullmatch(pattern, text)
        if match:
            return action, int(match[1])
    if kind in ('bath-heater', 'smart-toilet', 'exhaust'):
        match = re.fullmatch(r'(?:风速|模式)?(?:切换到|切到|调到|设为|调成|切换|开)?(暖风|换气|干燥|常温|座圈加热|低速|高速)(?:模式|档)?', text)
        if match:
            return ('fan' if kind == 'exhaust' else 'mode'), match[1]
    if kind == 'ac':
        mode = re.fullmatch(r'(?:模式)?(?:切换到|切到|设为|调成|切换|开)?(制冷|制热|送风|除湿)(?:模式)?', text)
        if mode:
            return 'mode', mode[1]
        fan = re.fullmatch(r'风速(?:调到|设为|改成|调成)?(自动|低|中|高)(?:档|挡)?', text)
        if fan:
            return 'fan', fan[1]
    raise Error('未识别到单一明确动作，可试“打开客厅灯”或“把客厅空调调到26度”')
