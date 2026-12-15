import json
import os
import sqlite3
import time
from contextlib import contextmanager, closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
now = time.time
load = json.loads
IntegrityError = sqlite3.IntegrityError


def dump(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


class Error(Exception):
    def __init__(self, message, status=422):
        super().__init__(message)
        self.status = status


def require(condition, message, status=422):
    if not condition:
        raise Error(message, status)


@contextmanager
def db():
    path = Path(os.environ.get("HOME_DB", ROOT / 'runtime/home.sqlite'))
    path.parent.mkdir(exist_ok=True, parents=True)
    with closing(sqlite3.connect(path)) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        with conn:
            conn.execute("BEGIN")
            yield conn


def emit(c, kind, entity):
    c.execute("INSERT INTO events(type,entity,time) VALUES(?,?,?)", (kind, entity, now()))


def cursor(c):
    return c.execute('SELECT COALESCE(MAX(id),0) FROM events').fetchone()[0]


def events_since(c, last):
    return [dict(r) for r in c.execute('SELECT * FROM events WHERE id>? ORDER BY id', (last,))]


def active_session(c, token):
    return bool(c.execute('SELECT 1 FROM sessions WHERE token=? AND expires>?', (token,now())).fetchone())


def add_session(c, token, expires):
    c.execute('INSERT INTO sessions VALUES(?,?)', (token,expires))


def remove_session(c, token):
    c.execute('DELETE FROM sessions WHERE token=?', (token,))


def config():
    return load((ROOT / 'backend/config/home.json').read_text(encoding='utf8'))


def init():
    with db() as c:
        for file in sorted((ROOT/'sql').glob('[0-9]*.sql')):
            if int(file.name.split('_')[0]) > c.execute('PRAGMA user_version').fetchone()[0]:
                c.executescript('BEGIN;\n'+file.read_text(encoding='utf8')+'\nCOMMIT;')
        c.execute("INSERT OR IGNORE INTO rooms VALUES('living-room','客厅')")
        for table in ['commands','scene_runs','scene_actions']:
            c.execute(f"UPDATE {table} SET status='interrupted' WHERE status='pending'")
        c.execute("UPDATE device_states SET sync=0")
        c.execute("UPDATE devices SET fault='normal'")
        c.execute("DELETE FROM sessions WHERE expires<?",(now(),))
        cfg = config()
        auto = cfg['automation']
        require(0 <= auto['dryStop'] < auto['dryStart'] <= 100, '除湿湿度阈值配置错误')
        for key, caps in cfg['capabilities'].items():
            c.execute('INSERT OR REPLACE INTO device_types VALUES(?,?)',(key,dump(caps)))
        seen = set()
        for t in cfg['furniture']:
            require(t['id'] not in seen and t['icon'] and t['name'] and t['width']>0 and t['height']>0 and
                    t.get('deviceType') in [None,*cfg['capabilities']], '模板配置错误 '+t['id'])
            seen.add(t['id'])
            c.execute('INSERT OR REPLACE INTO furniture_types VALUES(?,?)',(t['id'],dump(t)))
        for key, scene in cfg['scenes'].items():
            require(0 <= scene['delayMs'] <= 10000 and 0 <= scene['opening'] <= 100 and
                    1 <= scene.get('brightness',1) <= 100, '场景配置错误 '+key)
            c.execute('INSERT OR REPLACE INTO scenes VALUES(?,?)',(key,dump(scene)))
