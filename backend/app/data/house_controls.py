from .db import now


def state(c):
    return {key: bool(value) for key, value in c.execute('SELECT control,enabled FROM house_controls')}


def powered(c):
    return bool(c.execute("SELECT enabled FROM house_controls WHERE control='breaker'").fetchone()[0])


def set_state(c, key, enabled):
    c.execute('UPDATE house_controls SET enabled=? WHERE control=?', (enabled,key))


def failures(c, key, member):
    row = c.execute(
        'SELECT failures,expires FROM control_attempts WHERE control=? AND member_id=? AND expires>?',
        (key, member, now()),
    ).fetchone()
    return (row['failures'],row['expires']) if row else (0,now()+60)


def failed(c, key, member, failures, expires):
    c.execute(
        'INSERT INTO control_attempts VALUES(?,?,?,?) ON CONFLICT(control,member_id) '
        'DO UPDATE SET failures=excluded.failures, expires=excluded.expires',
        (key,member,failures+1,expires),
    )


def clear_failures(c, key, member):
    c.execute('DELETE FROM control_attempts WHERE control=? AND member_id=?', (key,member))
