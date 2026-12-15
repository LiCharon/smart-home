import hashlib

from .db import now, require


def find(c, username):
    return c.execute('SELECT * FROM members WHERE username=?', (username,)).fetchone()


def get(c, member_id):
    member = c.execute('SELECT * FROM members WHERE id=?', (member_id,)).fetchone()
    require(member, '成员不存在', 404)
    return member


def public(member):
    return dict(id=member['id'], username=member['username'], role=member['role'],
                active=bool(member['active']))


def all_members(c):
    return [public(member) for member in c.execute('SELECT * FROM members ORDER BY id')]


def exists(c):
    return c.execute('SELECT 1 FROM members LIMIT 1').fetchone() is not None


def create(c, username, password_hash, role):
    member_id = c.execute(
        'INSERT INTO members(username,password_hash,role) VALUES(?,?,?)',
        (username, password_hash, role),
    ).lastrowid
    return public(get(c, member_id))


def update(c, member_id, role, active):
    member = get(c, member_id)
    if member['active'] and member['role'] == 'admin' and (not active or role != 'admin'):
        require(c.execute(
            "SELECT 1 FROM members WHERE role='admin' AND active=1 AND id<>?", (member_id,)
        ).fetchone(), '家庭必须保留至少一名可登录的管理员', 409)
    if (role, active) != (member['role'], member['active']):
        c.execute('UPDATE members SET role=?,active=? WHERE id=?', (role, active, member_id))
        revoke(c, member_id)
    return public(get(c, member_id))


def reset(c, member_id, password_hash):
    get(c, member_id)
    c.execute('UPDATE members SET password_hash=? WHERE id=?', (password_hash, member_id))
    revoke(c, member_id)


def revoke(c, member_id):
    c.execute('DELETE FROM sessions WHERE member_id=?', (member_id,))


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def session_member(c, token):
    if not token:
        return None
    member = c.execute(
        'SELECT m.* FROM sessions s JOIN members m ON m.id=s.member_id '
        'WHERE s.token=? AND s.expires>? AND m.active=1', (token_hash(token), now()),
    ).fetchone()
    return public(member) if member else None


def add_session(c, token, expires, member_id):
    c.execute('INSERT INTO sessions VALUES(?,?,?)', (token_hash(token), expires, member_id))


def remove_session(c, token):
    if token:
        c.execute('DELETE FROM sessions WHERE token=?', (token_hash(token),))


def audit_start(c, member_id, method, path):
    return c.execute(
        'INSERT INTO audit_log(member_id,method,path,time) VALUES(?,?,?,?)',
        (member_id, method, path, now()),
    ).lastrowid


def audit_finish(c, audit_id, status):
    c.execute('UPDATE audit_log SET status=? WHERE id=?', (status, audit_id))


def audit_recent(c):
    return [dict(row) for row in c.execute(
        'SELECT a.*,m.username FROM audit_log a JOIN members m ON m.id=a.member_id '
        'ORDER BY a.id DESC LIMIT 100'
    )]
