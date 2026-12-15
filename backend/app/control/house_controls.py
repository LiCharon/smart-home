import json
import re
import secrets

from ..data import automation, equipment, house_controls, members
from ..data.db import database_path, db, emit, require
from .bootstrap import write_local_json

CONTROLS = {'door':'entry-door','breaker':'main-breaker'}


def password_path(key):
    path = database_path()
    return path.with_name(f'{path.stem}.{CONTROLS[key]}.password.json')


def provision():
    with db(write=True):
        used = set()
        for key in CONTROLS:
            path = password_path(key)
            if not path.exists():
                password = f'{secrets.randbelow(100_000_000):08d}'
                while password in used:
                    password = f'{secrets.randbelow(100_000_000):08d}'
                write_local_json(path, {'password':password})
            used.add(read_password(key))


def read_password(key):
    try:
        password = json.loads(password_path(key).read_text(encoding='utf8')).get('password')
        if isinstance(password,str) and re.fullmatch(r'[0-9]{8}',password):
            return password
    except (OSError, ValueError, AttributeError):
        pass
    return None


def change(key, enabled, password, token):
    stored = read_password(key)
    require(stored, '操作密码文件不可用', 503)
    with db(write=True) as c:
        actor = members.session_member(c,token)
        require(actor, '请重新登录', 401)
        require(actor['role']=='admin' or (actor['role']=='member' and key=='door'),
                '当前角色无权执行此操作',403)
        failures, expires = house_controls.failures(c,key,actor['id'])
        require(failures<5, '尝试次数过多，请稍后重试',429)
        verified = secrets.compare_digest(stored,password)
        if not verified:
            house_controls.failed(c,key,actor['id'],failures,expires)
        else:
            house_controls.clear_failures(c,key,actor['id'])
            state = house_controls.state(c)
            if state[key]!=enabled:
                if key=='breaker' and not enabled:
                    require(not equipment.any_pending(c) and not automation.running(c),
                            '有设备或场景正在执行，请稍后断电',409)
                house_controls.set_state(c,key,enabled)
                state[key]=enabled
                emit(c,'controls.updated',key)
    require(verified, '操作密码错误',403)
    return state
