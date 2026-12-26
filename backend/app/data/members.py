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


def audit_start(c, member, method, path):
    return c.execute(
        'INSERT INTO audit_log(member_id,role,method,path,time) VALUES(?,?,?,?,?)',
        (member['id'],member['role'],method,path,now()),
    ).lastrowid


def audit_finish(c, audit_id, status, category='其他', action='', target='', reason='', command_id=None, run_id=None):
    c.execute('UPDATE audit_log SET status=?,category=?,action=?,target=?,reason=?,command_id=?,run_id=? WHERE id=?',
              (status,category,action,target,reason,command_id,run_id,audit_id))


def event(c,member,category,action,target='',status=200,run_id=None,reason=''):
    actor=member or {'id':None,'role':'system'}
    rid=audit_start(c,actor,'SYSTEM' if not member else 'SESSION','')
    audit_finish(c,rid,status,category,action,target,run_id=run_id,reason=reason)


def audit_recent(c,mid=None,start=0,end=1e12,category='',result='',q='',before=None):
    rows=c.execute("""WITH entries AS (
        SELECT a.*,COALESCE(m.username,CASE WHEN a.category='账号' THEN '未登录' ELSE '系统' END) username,
        CASE WHEN a.status IS NULL THEN 'interrupted'
             WHEN a.status=403 AND a.reason NOT LIKE '%密码%' THEN 'denied'
             WHEN a.status>=400 THEN 'failed'
             WHEN cmd.status IS NOT NULL THEN cmd.status
             WHEN run.status IS NOT NULL THEN run.status
             WHEN a.status=202 THEN 'accepted' ELSE 'success' END result,
        COALESCE(cmd.reason,run.explanation,a.reason) detail
        FROM audit_log a LEFT JOIN members m ON m.id=a.member_id
        LEFT JOIN commands cmd ON cmd.id=a.command_id AND cmd.member_id=a.member_id
        LEFT JOIN scene_runs run ON run.id=a.run_id AND run.member_id IS a.member_id
        WHERE (? IS NULL OR a.member_id=?) AND a.time BETWEEN ? AND ?
          AND (? IS NULL OR a.id<?) AND (?='' OR a.category=?)
    ) SELECT * FROM entries WHERE (?='' OR result=?)
        AND instr(lower(username||' '||action||' '||target||' '||path||' '||detail),lower(?))>0
        ORDER BY id DESC LIMIT 100""",
        (mid,mid,start,end,before,before,category,category,result,result,q))
    return [dict(row) for row in rows]
