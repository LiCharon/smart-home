"""Layout persistence. All writes share the caller's transaction."""
from .db import dump, load


def rooms(c):
    return [dict(r) for r in c.execute('SELECT * FROM rooms')]


def add_room(c, key, name):
    c.execute('INSERT INTO rooms VALUES(?,?)', (key, name))


def seed_rooms(c, rows):
    c.executemany('INSERT OR IGNORE INTO rooms VALUES(?,?)', rows)


def read(c):
    r = c.execute('SELECT * FROM floor_plans').fetchone()
    return dict(version=r['version'], walls=load(r['walls']),
                furniture=[load(row['data']) for row in c.execute('SELECT data FROM furniture')])


def update_walls(c, base, walls):
    return c.execute('UPDATE floor_plans SET walls=?,version=? WHERE version=?',
                     (dump(walls), base+1, base)).rowcount


def replace_items(c, items):
    c.execute('DELETE FROM furniture')
    c.executemany('INSERT INTO furniture VALUES(?,?,?,?,?)',
                  [(o['id'], o['roomId'], o['typeId'], o['deviceId'], dump(o)) for o in items])
    c.execute('DELETE FROM guest_devices WHERE NOT EXISTS (SELECT 1 FROM furniture f WHERE f.device=guest_devices.device)')
    c.execute('UPDATE devices SET hold=0,guest_hold=NULL WHERE guest_hold IS NOT NULL AND NOT EXISTS '
              '(SELECT 1 FROM guest_devices g WHERE g.device=devices.id AND g.member_id=devices.guest_hold)')


def is_bound(c, did):
    return bool(c.execute('SELECT 1 FROM furniture WHERE device=?', (did,)).fetchone())
