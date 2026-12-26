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
    assert visible and visible[0].keys() == {'id','name','type','online','sync','state','updated'}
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
            assert conn.execute('PRAGMA user_version').fetchone()[0] == 5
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
