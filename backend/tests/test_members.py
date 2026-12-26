import sqlite3

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend.app import main
from backend.app.control.bootstrap import initial_accounts
from backend.app.data.db import ROOT


RESET_PASSWORD = 'reset-test-password'
SHARED = 'test-password-for-two-members'


def sign_in(client, username, password=SHARED, status=200):
    client.cookies.clear()
    response = client.post('/api/session', json={'username': username, 'password': password})
    assert response.status_code == status
    return client.cookies.get('session')


def use_cookie(client, cookie):
    client.cookies.clear()
    if cookie:
        client.cookies.set('session', cookie)


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv('HOME_DB', str(tmp_path / 'members.sqlite'))
    monkeypatch.setattr(main, 'DEMO', True)
    with TestClient(main.app) as app:
        yield app


def add_account(client, username, role):
    response = client.post('/api/members', json={
        'username': username, 'password': SHARED, 'role': role,
    })
    assert response.status_code == 201
    assert response.json().keys() == {'id', 'username', 'role', 'active'}
    return response.json()['id']


def test_role_matrix_and_operator_records(client):
    assert client.get('/api/devices').status_code == 401
    assert client.put('/api/floor-plan', json={}).status_code == 401
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect('/ws/state'):
            pass

    admin = sign_in(client, 'admin', initial_accounts()['admin']['password'])
    member_id = add_account(client, 'resident', 'member')
    add_account(client, 'visitor', 'guest')
    assert client.post('/api/demo').is_success
    assert client.put('/api/furniture-types/sofa', json={
        'name':'大沙发', 'width':3, 'height':1.1,
    }).is_success
    assert client.put('/api/scenes/away', json={
        'name':'全部离家', 'room':None, 'opening':0, 'delayMs':10, 'continueOnError':True,
    }).is_success

    guest = sign_in(client, 'visitor')
    visible = client.get('/api/guest/devices').json()
    assert visible['devices']==[]
    for path in ('devices', 'floor-plan', 'scene-runs', 'devices/lamp-01/state-logs', 'members', 'audit'):
        assert client.get('/api/' + path).status_code == 403
    assert client.post('/api/devices/lamp-01/commands', json={}).status_code == 403
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect('/ws/state'):
            pass

    sign_in(client, 'RESIDENT')
    assert client.get('/api/session').json()['member']['role'] == 'member'
    for method, path in (
        ('PUT','floor-plan'), ('POST','furniture/import'), ('POST','rooms'),
        ('DELETE','devices/lamp-01'), ('POST','members'), ('PATCH',f'members/{member_id}'),
        ('PUT',f'members/{member_id}/password'), ('PUT','furniture-types/sofa'), ('PUT','scenes/home'), ('PUT','custom-scenes/custom-x'), ('DELETE','custom-scenes/custom-x'),
        ('POST','env/latest'), ('PUT','automation'), ('POST','devices/lamp-01/simulation?mode=offline'),
        ('GET','furniture/export'), ('GET','members'), ('GET','audit'),
    ):
        assert client.request(method, '/api/' + path).status_code == 403
    assert client.get('/api/scenes').json()['away']['name'] == '全部离家'
    assert client.get('/api/devices/lamp-01/state-logs').is_success
    with client.websocket_connect('/ws/state') as ws:
        assert ws.receive_json()['type'] == 'snapshot'

    command = {'requestId':'resident-command','capability':'power','value':True}
    assert client.post('/api/devices/lamp-01/commands', json=command).status_code == 202
    assert client.get('/api/commands/resident-command').json()['member_id'] == member_id
    assert client.post('/api/devices/lamp-01/takeover').is_success
    assert client.post('/api/devices/lamp-01/release').is_success
    run = client.post('/api/scenes/away/runs', json={'requestId':'resident-scene'})
    assert run.status_code == 202
    assert client.get('/api/scene-runs/resident-scene').json()['member_id'] == member_id

    use_cookie(client, admin)
    assert client.post('/api/devices/lamp-01/commands', json=command).status_code == 409
    audit = client.get('/api/audit').json()
    assert any(r['member_id'] == member_id and r['path'] == '/api/floor-plan' and r['status'] == 403
               for r in audit)
    assert any(r['path'] == '/api/scenes/away' and r['status'] == 200 for r in audit)
    use_cookie(client, guest)
    assert client.get('/api/guest/devices').is_success


def test_account_changes_revoke_sessions_and_protect_last_admin(client):
    admin = sign_in(client, 'admin', initial_accounts()['admin']['password'])
    admin_id = client.get('/api/session').json()['member']['id']
    assert client.patch(f'/api/members/{admin_id}', json={'role':'guest','active':True}).status_code == 409
    assert client.patch(f'/api/members/{admin_id}', json={'role':'admin','active':False}).status_code == 409
    member_id = add_account(client, 'resident', 'member')
    old_session = sign_in(client, 'resident')
    assert sign_in(client, 'resident') != old_session
    with client.websocket_connect('/ws/state') as ws:
        assert ws.receive_json()['type'] == 'snapshot'
        use_cookie(client, admin)
        assert client.patch(f'/api/members/{member_id}', json={'role':'member','active':False}).is_success
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
        assert closed.value.code == 1008
    use_cookie(client, old_session)
    assert client.get('/api/devices').status_code == 401
    sign_in(client, 'resident', status=401)
    use_cookie(client, admin)
    assert client.patch(f'/api/members/{member_id}', json={'role':'guest','active':True}).is_success
    guest = sign_in(client, 'resident')
    use_cookie(client, admin)
    assert client.put(f'/api/members/{member_id}/password', json={'password':RESET_PASSWORD}).is_success
    use_cookie(client, guest)
    assert client.get('/api/guest/devices').status_code == 401
    sign_in(client, 'resident', status=401)
    sign_in(client, 'resident', RESET_PASSWORD)
    assert client.get('/api/session').json()['member']['role'] == 'guest'
    assert client.delete('/api/session').is_success
    assert client.get('/api/guest/devices').status_code == 401


def test_v1_migration_and_persistent_credentials(tmp_path, monkeypatch):
    file = tmp_path / 'previous.sqlite'
    monkeypatch.setenv('HOME_DB', str(file))
    with sqlite3.connect(file) as conn:
        conn.executescript((ROOT / 'sql/001_initial.sql').read_text(encoding='utf8'))
        conn.execute("INSERT INTO sessions VALUES('legacy',9999999999)")
        conn.execute('UPDATE floor_plans SET version=42')
        conn.execute("INSERT INTO commands VALUES('old-command','old-lamp','power','true',"
                     "'manual','success','已确认',1)")
        conn.execute("INSERT INTO scene_runs VALUES('old-scene','away','success','已执行',1,'{}')")

    with TestClient(main.app) as client:
        use_cookie(client, 'legacy')
        assert client.get('/api/floor-plan').status_code == 401
        accounts = initial_accounts()
        assert set(accounts) == {'admin', 'member', 'guest'}
        for role, creds in accounts.items():
            sign_in(client, **creds)
            assert client.get('/api/session').json()['member']['role'] == role
        sign_in(client, **accounts['admin'])
        assert client.get('/api/floor-plan').json()['version'] == 42
        assert client.get('/api/commands/old-command').json()['status'] == 'success'
        assert client.get('/api/scene-runs/old-scene').json()['status'] == 'success'
        add_account(client, 'resident', 'member')
        add_account(client, 'visitor', 'guest')
        with sqlite3.connect(file) as conn:
            assert conn.execute('PRAGMA user_version').fetchone()[0] == 6
            salted = [r[0] for r in conn.execute(
                "SELECT password_hash FROM members WHERE username IN ('resident','visitor')"
            )]
            assert len(set(salted)) == 2 and all(SHARED not in value for value in salted)
            stored = conn.execute('SELECT token, member_id FROM sessions').fetchone()
            assert stored[0] != client.cookies.get('session') and stored[1] is not None
        assert client.put('/api/furniture-types/sofa', json={
            'name':'保存后的模板','width':3,'height':1.5,
        }).is_success
        admin_id = client.get('/api/session').json()['member']['id']
        assert client.put(f'/api/members/{admin_id}/password', json={'password':RESET_PASSWORD}).is_success
    with TestClient(main.app) as client:
        sign_in(client, **accounts['admin'], status=401)
        sign_in(client, 'admin', RESET_PASSWORD)
        assert client.get('/api/furniture-types').json()['furniture'][0]['name'] == '保存后的模板'


def test_guest_grants_and_revocation(client):
    import time
    from backend.app.data.db import db
    admin=sign_in(client,'admin',initial_accounts()['admin']['password'])
    assert client.post('/api/demo').is_success
    mid=add_account(client,'visitor','guest')
    grant=f'/api/members/{mid}/access'
    saved=client.get(grant).json()
    assert 86380<saved['expires']-time.time()<=86400
    controls=saved['devices']
    assert controls==saved['recommended'] and len(controls)==6
    options=saved['options']
    assert {d['room'] for d in options if d['id'] in controls}=={'living-room','bath'}
    for d in options:
        if d['type'] in ('sensor','bath-heater','fridge','towel-warmer'):
            assert client.put(grant,json=dict(expires=None,devices={d['id']:'control'})).status_code==422
    assert client.put(grant,json=dict(expires=1,devices=controls)).status_code==422
    assert client.get(grant).json()['devices']==controls
    guest=sign_in(client,'visitor')
    view='/api/guest/devices'
    visible=client.get(view).json()['devices']
    assert {d['id'] for d in visible}==set(controls)
    assert all('room' not in d and 'hold' not in d for d in visible)
    assert client.get('/api/my-audit').status_code==403
    def send(did,rid):
        return client.post(view+'/'+did+'/commands',json=dict(requestId=rid,capability='power',value=True))
    for d in options:
        if controls.get(d['id'])!='control':
            assert send(d['id'],'blocked').status_code==403
    assert send('lamp-01','first').json()['status']=='success'
    assert send('lamp-01','again').json()['status']=='success'
    use_cookie(client,admin)
    lamp=next(d for d in client.get('/api/devices').json()['devices'] if d['id']=='lamp-01')
    assert lamp['hold']>time.time()+110
    assert client.post('/api/devices/lamp-01/takeover').is_success
    use_cookie(client,guest)
    assert send('lamp-01','pinned').status_code==403
    assert client.post('/api/devices/lamp-01/release').status_code==403
    use_cookie(client,admin)
    assert client.post('/api/devices/lamp-01/release').is_success
    assert client.put(grant,json=dict(devices={'lamp-01':'view'},expires=None)).is_success
    use_cookie(client,guest)
    assert len(client.get(view).json()['devices'])==1
    assert send('lamp-01','read').status_code==403
    use_cookie(client,admin)
    assert client.put(grant,json=dict(devices={'lamp-01':'control'},expires=None)).is_success
    with db(write=True) as c:
        c.execute('UPDATE guest_access SET expires=1 WHERE member_id=?',(mid,))
    use_cookie(client,guest)
    assert client.get(view).json()['devices']==[]
    assert send('lamp-01','expired').status_code==403
    use_cookie(client,admin)
    for _ in range(2):
        assert len([e for e in client.get('/api/audit').json() if e['action']=='授权到期'])==1
    assert client.delete(grant).is_success
    use_cookie(client,guest)
    assert client.get(view).json()['status']=='none'
    assert send('lamp-01','revoked').status_code==403


def test_audit_final_result_and_self_scope(client):
    import time
    admin=sign_in(client,'admin',initial_accounts()['admin']['password'])
    assert client.post('/api/demo').is_success
    member=add_account(client,'resident','member')
    assert client.post('/api/devices/lamp-01/simulation?mode=reject').is_success
    sign_in(client,'resident','wrong-password',401)
    sign_in(client,'resident')
    assert client.post('/api/devices/lamp-01/commands',json=dict(requestId='reject',capability='power',value=True)).status_code==202
    time.sleep(.4)
    rows=client.get('/api/my-audit?member=1').json()
    assert rows and all(e['member_id']==member for e in rows)
    assert any(e['status']==202 and e['result']=='failed' and e['detail']=='设备拒绝' for e in rows)
    assert client.put('/api/house-controls/breaker',json=dict(enabled=False,password='12345678')).status_code==403
    use_cookie(client,admin)
    audit=client.get('/api/audit').text
    for secret in ('12345678','wrong-password',SHARED,admin):
        assert secret not in audit
    assert client.get('/api/audit',params=dict(member=member,result='denied')).json()[0]['target']=='家庭总闸'
    assert client.get('/api/audit',params=dict(q='客厅灯',result='failed')).json()[0]['action']=='开启'
    assert client.get('/api/audit',params=dict(category='账号',result='failed')).json()[0]['action']=='登录失败'
    assert client.post('/api/scenes/custom-bath/runs',json={'requestId':'bath'}).is_success
    for _ in range(80):
        run=client.get('/api/audit?category=场景').json()[0]
        if run['result']!='pending':
            break
        time.sleep(.1)
    assert run['result']=='success' and run['run_id']=='bath'
    assert client.get('/api/audit?before=1').json()==[]


def test_away_guest_and_removed_binding(client):
    import time
    admin=sign_in(client,'admin',initial_accounts()['admin']['password'])
    plan=client.put('/api/floor-plan',json=dict(baseVersion=0,walls=[],furniture=[
        dict(id='light',typeId='lamp',roomId='living-room',x=2,y=2)])).json()
    did=plan['furniture'][0]['deviceId']
    mid=add_account(client,'visitor','guest')
    guest=sign_in(client,'visitor')
    def send(rid):
        return client.post('/api/guest/devices/'+did+'/commands',json=dict(requestId=rid,capability='power',value=True))
    assert send('open').json()['status']=='success'
    for key in ('away','home'):
        use_cookie(client,admin)
        assert client.post('/api/scenes/'+key+'/runs',json={'requestId':key}).is_success
        for _ in range(60):
            if client.get('/api/scene-runs/'+key).json()['status']!='pending':
                break
            time.sleep(.05)
        use_cookie(client,guest)
        lamp=client.get('/api/guest/devices').json()['devices'][0]
        assert lamp['state']['power']==(key=='home')
        assert send('try-'+key).status_code==(403 if key=='away' else 200)
    use_cookie(client,admin)
    assert client.put('/api/floor-plan',json=dict(baseVersion=1,walls=[],furniture=[])).is_success
    assert not client.get(f'/api/members/{mid}/access').json()['devices']
    use_cookie(client,guest)
    assert send('missing').status_code==403


def test_pending_guest_command_cancelled_on_revocation(client,monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event
    import asyncio
    from backend.app.control import service
    admin=sign_in(client,'admin',initial_accounts()['admin']['password'])
    assert client.post('/api/demo').is_success
    mid=add_account(client,'visitor','guest')
    guest=sign_in(client,'visitor')
    started=Event()
    resume=Event()
    async def delayed(fault):
        started.set()
        await asyncio.wait_for(asyncio.to_thread(resume.wait,5),timeout=6)
        return 'success','设备确认'
    monkeypatch.setattr(service,'execute',delayed)
    with ThreadPoolExecutor(1) as pool:
        call=pool.submit(client.post,'/api/guest/devices/lamp-01/commands',
                         json=dict(requestId='revoked-in-flight',capability='power',value=True))
        assert started.wait(3)
        use_cookie(client,admin)
        pending=client.get('/api/audit?result=pending').json()
        assert pending and pending[0]['command_id']=='revoked-in-flight'
        assert client.delete(f'/api/members/{mid}/access').is_success
        resume.set()
        assert call.result().json()['status']=='failed'
    assert not next(d for d in client.get('/api/devices').json()['devices'] if d['id']=='lamp-01')['state']['power']
    assert client.get('/api/audit?result=failed').json()[0]['command_id']=='revoked-in-flight'
    use_cookie(client,guest)
    assert client.get('/api/guest/devices').json()['devices']==[]


def test_guest_access_persists_without_expanding(client):
    admin=sign_in(client,'admin',initial_accounts()['admin']['password'])
    plan=client.post('/api/demo').json()
    mid=add_account(client,'visitor','guest')
    path=f'/api/members/{mid}/access'
    assert client.put(path,json=dict(devices={'lamp-01':'control'},expires=None)).is_success
    extra=dict(id='extra',typeId='lamp',roomId='living-room',x=2,y=2)
    assert client.post('/api/furniture?baseVersion=1',json=extra).is_success
    main.init()
    sign_in(client,'visitor')
    assert [d['id'] for d in client.get('/api/guest/devices').json()['devices']]==['lamp-01']
    use_cookie(client,admin)
    assert client.patch(f'/api/members/{mid}',json={'role':'guest','active':False}).is_success
    assert client.patch(f'/api/members/{mid}',json={'role':'guest','active':True}).is_success
    assert not client.get(path).json()['devices']
