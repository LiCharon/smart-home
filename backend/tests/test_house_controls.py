import pytest
from fastapi.testclient import TestClient

from backend.app import main
from backend.app.control.bootstrap import initial_accounts
from backend.app.control.house_controls import read_password


@pytest.fixture
def client(tmp_path,monkeypatch):
    monkeypatch.setenv('HOME_DB',str(tmp_path/'controls.sqlite'))
    monkeypatch.setattr(main,'DEMO',True)
    with TestClient(main.app) as c:
        yield c


def login(client,role):
    assert client.post('/api/session',json=initial_accounts()[role]).is_success


def change(client,key,enabled,password):
    return client.put('/api/house-controls/'+key,json={'enabled':enabled,'password':password})


def test_independent_passwords_and_permissions(client):
    door, breaker = read_password('door'), read_password('breaker')
    assert door and breaker and door!=breaker
    assert client.get('/api/house-controls').status_code==401
    assert change(client,'door',True,door).status_code==401
    login(client,'guest')
    assert client.get('/api/house-controls').status_code==403
    assert change(client,'door',True,door).status_code==403
    login(client,'member')
    assert client.get('/api/house-controls').json()=={'door':False,'breaker':True}
    assert change(client,'breaker',False,breaker).status_code==403
    assert change(client,'door',True,breaker).status_code==403
    assert not client.get('/api/devices').json()['controls']['door']
    assert change(client,'door',True,door).json()['door'] is True
    assert change(client,'door',False,door).json()['door'] is False
    for _ in range(5):
        assert change(client,'door',True,breaker).status_code==403
    assert change(client,'door',True,door).status_code==429
    login(client,'admin')
    assert change(client,'door',True,door).is_success
    assert change(client,'breaker',False,door).status_code==403


def test_breaker_pauses_devices_and_scenes_until_restored(client):
    login(client,'admin')
    assert client.post('/api/demo').is_success
    before=client.get('/api/devices').json()['devices']
    breaker=read_password('breaker')
    assert change(client,'breaker',False,breaker).json()['breaker'] is False
    state=client.get('/api/devices').json()
    assert state['controls']['breaker'] is False
    assert all(not d['online'] and not d['state'].get('power') for d in state['devices'])
    command={'requestId':'breaker-check','capability':'power','value':True}
    assert client.post('/api/devices/lamp-01/commands',json=command).status_code==409
    assert client.post('/api/scenes/away/runs',json={'requestId':'breaker-scene'}).status_code==409
    assert change(client,'door',True,read_password('door')).is_success
    assert change(client,'breaker',True,breaker).json()['breaker'] is True
    after=client.get('/api/devices').json()['devices']
    assert after==before
    assert client.post('/api/devices/lamp-01/commands',json=command).status_code==202
