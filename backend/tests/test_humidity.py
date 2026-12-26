import time

import pytest
from fastapi.testclient import TestClient

from backend.app import main
from backend.app.control.bootstrap import initial_accounts


@pytest.fixture
def family(tmp_path,monkeypatch):
    monkeypatch.setenv('HOME_DB',str(tmp_path/'humidity.sqlite'))
    with TestClient(main.app) as client:
        assert client.post('/api/session',json=initial_accounts()['admin']).is_success
        layout={'baseVersion':0,'walls':[],'furniture':[
            {'id':kind,'typeId':kind,'roomId':'living-room','x':i+1,'y':2}
            for i,kind in enumerate(('humidifier','dehumidifier'))
        ]}
        saved=client.put('/api/floor-plan',json=layout)
        assert saved.is_success
        devices={o['typeId']:o['deviceId'] for o in saved.json()['furniture']}
        yield client,devices


def sample(client,value,online=True):
    reading=dict(season='春季',indoor=23,outdoor=24,humidity=value,lux=450,online=online,occupied=True)
    assert client.post('/api/env/latest',json=reading).is_success


def await_power(client, expected):
    deadline=time.monotonic()+7
    while time.monotonic()<deadline:
        snapshot=client.get('/api/devices').json()
        states={d['type']:d['state']['power'] for d in snapshot['devices']}
        pending=any(c['status']=='pending' for c in snapshot['commands'])
        running=any(r['status']=='pending' for r in client.get('/api/scene-runs').json())
        if not pending and not running and tuple(states[k] for k in ('humidifier','dehumidifier'))==expected:
            return
        time.sleep(.05)
    pytest.fail(f'湿度设备未达到预期状态 {expected}')


def test_humidity_thresholds_and_manual_priority(family):
    client,devices=family
    assert not client.get('/api/devices').json()['rule']['enabled']
    sample(client,29)
    await_power(client,(True,False))
    sample(client,81)
    await_power(client,(False,True))
    sample(client,80)
    await_power(client,(False,False))
    sample(client,30)
    await_power(client,(False,False))
    sample(client,29,online=False)
    await_power(client,(False,False))

    humidifier=devices['humidifier']
    assert client.post(f'/api/devices/{humidifier}/commands',json={
        'capability':'power','value':True,'requestId':'manual-humidifier',
    }).status_code==202
    await_power(client,(True,False))
    sample(client,90)
    await_power(client,(True,False))
    assert client.post(f'/api/devices/{humidifier}/release').is_success
    sample(client,90)
    await_power(client,(False,True))


def test_latest_sample_is_applied_after_an_inflight_scene(family):
    client,_=family
    sample(client,29)
    sample(client,85)
    await_power(client,(False,True))


def test_away_survives_restart_and_manual_override(family):
    client,devices=family
    sample(client,90)
    await_power(client,(False,True))
    assert client.post('/api/scenes/away/runs',json={'requestId':'leave'}).is_success
    await_power(client,(False,False))
    main.init()
    assert client.get('/api/devices').json()['rule']['away']
    for humidity in (90,20):
        sample(client,humidity)
        await_power(client,(False,False))
    path='/api/devices/'+devices['dehumidifier']
    assert client.post(path+'/commands',json=dict(capability='power',value=True,requestId='manual')).is_success
    await_power(client,(False,True))
    sample(client,90)
    await_power(client,(False,True))
    assert client.post(path+'/release').is_success
    assert client.post('/api/scenes/away/runs',json={'requestId':'leave-again'}).is_success
    await_power(client,(False,False))
    assert client.post('/api/scenes/home/runs',json={'requestId':'return'}).is_success
    await_power(client,(False,True))
    assert not client.get('/api/devices').json()['rule']['away']
