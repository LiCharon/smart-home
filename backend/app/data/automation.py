"""Samples, automation flags and scene execution history."""
from .db import dump, load, now


def latest(c):
    r=c.execute('SELECT * FROM environment_logs ORDER BY id DESC LIMIT 1').fetchone()
    return (load(r['value'])|{'time':r['time']}) if r else {}


def sample(c, value):
    c.execute('INSERT INTO environment_logs(value,time) VALUES(?,?)', (dump(value),now()))


def rule(c):
    return dict(c.execute('SELECT * FROM automation_rules').fetchone())


def set_away(c, away):
    if away:
        c.execute('UPDATE devices SET hold=0,guest_hold=NULL WHERE guest_hold IS NOT NULL')
    c.execute('UPDATE automation_rules SET away=?', (away,))


def set_enabled(c, enabled, reason):
    c.execute('UPDATE automation_rules SET enabled=?,reason=?', (enabled,reason))


def set_reason(c, reason):
    c.execute('UPDATE automation_rules SET reason=?', (reason,))


def has_pending_action(c, did):
    return bool(c.execute("SELECT 1 FROM scene_actions WHERE device=? AND status='pending'", (did,)).fetchone())


def running(c):
    return bool(c.execute("SELECT 1 FROM scene_runs WHERE status='pending'").fetchone())


def recent_runs(c):
    return [dict(r) for r in c.execute('SELECT * FROM scene_runs ORDER BY time DESC LIMIT 20')]


def get_run(c, rid):
    row=c.execute('SELECT r.*,m.username AS operator FROM scene_runs r '
                  'LEFT JOIN members m ON m.id=r.member_id WHERE r.id=?', (rid,)).fetchone()
    return dict(row) if row else None


def actions(c, rid):
    return [dict(r) for r in c.execute('SELECT * FROM scene_actions WHERE run=? ORDER BY position', (rid,))]


def insert_run(c, rid, key, why, cfg, steps, member_id):
    c.execute("INSERT INTO scene_runs VALUES(?,?,'pending',?,?,?,?)",
              (rid,key,why,now(),dump(cfg),member_id))
    c.executemany("INSERT INTO scene_actions VALUES(?,?,?,?,'pending','')",
                  [(rid,i,did,text) for i,(did,text) in enumerate(steps)])


def finish_action(c, rid, position, status, reason):
    c.execute('UPDATE scene_actions SET status=?,reason=? WHERE run=? AND position=?',
              (status,reason,rid,position))


def finish_run(c, rid, status):
    c.execute('UPDATE scene_runs SET status=? WHERE id=?', (status,rid))
