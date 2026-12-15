"""Device rows, confirmed state, history and command storage."""
from .db import dump, load, now


def create(c, did, kind, room, name, state):
    c.execute('INSERT INTO devices(id,type,room,name) VALUES(?,?,?,?)', (did,kind,room,name))
    c.execute('INSERT INTO device_states VALUES(?,?,1,?,0)', (did,dump(state),now()))


def device_types(c):
    return dict(c.execute('SELECT id,type FROM devices'))


def assign(c, did, room, name):
    c.execute('UPDATE devices SET room=?,name=? WHERE id=?', (room,name,did))


def remove(c, did):
    return c.execute('DELETE FROM devices WHERE id=?', (did,)).rowcount


def devices(c):
    rows=c.execute("""SELECT d.*,s.value,s.version,s.updated,s.sync,f.id AS furnitureId
        FROM devices d JOIN device_states s ON s.device=d.id LEFT JOIN furniture f ON f.device=d.id""")
    return [dict(**dict(r),state=load(r['value']),online=r['fault']!='offline') for r in rows]


def record_state(c, did, changes):
    row=c.execute('SELECT value FROM device_states WHERE device=?', (did,)).fetchone()
    t=now()
    c.execute('UPDATE device_states SET value=?,version=version+1,updated=?,sync=0 WHERE device=?',
              (dump(load(row['value'])|changes),t,did))
    c.executemany('INSERT INTO device_state_logs(device,capability,value,time) VALUES(?,?,?,?)',
                  [(did,name,dump(value),t) for name,value in changes.items()])


def history(c, did, capability, start, end, page):
    rows=c.execute("""SELECT * FROM device_state_logs WHERE device=? AND (capability=? OR ?='')
        AND time BETWEEN ? AND ? ORDER BY id DESC LIMIT 100 OFFSET ?""",
        (did,capability,capability,start,end,(page-1)*100))
    return [dict(r)|{'value':load(r['value'])} for r in rows][::-1]


def set_hold(c, did, until):
    c.execute('UPDATE devices SET hold=? WHERE id=?', (until,did))


def set_fault(c, did, mode):
    c.execute('UPDATE devices SET fault=? WHERE id=?', (mode,did))


def mark_unsynced(c, did):
    c.execute('UPDATE device_states SET sync=1 WHERE device=?', (did,))


def command(c, rid):
    row=c.execute('SELECT * FROM commands WHERE id=?', (rid,)).fetchone()
    return dict(row) if row else None


def recent_commands(c):
    return [dict(r) for r in c.execute('SELECT * FROM commands ORDER BY time DESC LIMIT 40')]


def has_pending_command(c, did):
    return bool(c.execute("SELECT 1 FROM commands WHERE device=? AND status='pending'", (did,)).fetchone())


def insert_command(c, rid, did, cap, value, source):
    c.execute("INSERT INTO commands VALUES(?,?,?,?,?,'pending','执行中',?)",
              (rid,did,cap,dump(value),source,now()))


def finish_command(c, rid, status, reason):
    c.execute('UPDATE commands SET status=?,reason=? WHERE id=?', (status,reason,rid))
