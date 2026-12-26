import time
import pytest
from fastapi.testclient import TestClient
from backend.app import main
from backend.app.control.bootstrap import initial_accounts
from backend.app.policy.scenes import climate


@pytest.fixture
def client(tmp_path,monkeypatch):
    monkeypatch.setenv('HOME_DB',str(tmp_path/'test.sqlite'))
    monkeypatch.setattr(main,'DEMO',True)
    with TestClient(main.app) as c:
        admin = initial_accounts()['admin']
        assert c.get('/api/devices').status_code==401
        assert c.post('/api/session',json=admin|{'password':'wrong'}).status_code==401
        assert c.post('/api/session',json=admin).is_success
        yield c


def test_empty(client):
    body={'baseVersion':0,'walls':[],'furniture':[]}
    assert client.put('/api/floor-plan',json=body).json()['version']==1
    assert client.put('/api/floor-plan',json=body).status_code==409
    assert client.post('/api/demo').status_code==409
    body.update(baseVersion=1,walls=[{'start':[0,0],'end':[0,0]}])
    assert client.put('/api/floor-plan',json=body).status_code==422
    assert client.get('/api/floor-plan').json()['version']==1


def test_full_demo(client):
    import json
    from backend.app.data.db import ROOT
    snapshot=json.loads((ROOT/'model/两室一厅一厨一卫.json').read_text(encoding='utf8'))
    plan=client.post('/api/demo').json()
    assert plan['version']==1
    assert len(plan['furniture'])==45
    assert plan['walls']==snapshot['plan']['walls']
    assert client.get('/api/rooms').json()==snapshot['rooms']
    expected={o['id']:o for o in snapshot['plan']['furniture']}
    devices={d['id']:d for d in client.get('/api/devices').json()['devices']}
    assert len(devices)==17
    assert {o['deviceId'] for o in plan['furniture'] if o['deviceId']}==set(devices)
    for o in plan['furniture']:
        original=expected[o['id']]
        assert o==original|{'deviceId':o['deviceId']}
        assert bool(o['deviceId'])==bool(original['deviceId'])
        if o['deviceId']:
            assert devices[o['deviceId']]['room']==o['roomId']
            if original['deviceId']!='lamp-01':
                assert o['deviceId']!=original['deviceId']
    scene=client.get('/api/scenes').json()['custom-bath']
    assert scene['name']=='洗浴模式' and not scene['continueOnError']
    assert [(devices[s['device']]['type'],s['capability'],s['value'],s['delayMs']) for s in scene['steps']]==[
        ('lamp','power',True,0),('bath-heater','power',True,0),('bath-heater','mode','暖风',0),
        ('exhaust','power',True,3000),('towel-warmer','power',True,0)]
    assert all(devices[s['device']]['room']=='bath' for s in scene['steps'])
    assert client.delete('/api/custom-scenes/custom-bath').is_success
    assert client.post('/api/demo').status_code==409
    assert client.get('/api/floor-plan').json()==plan
    assert 'custom-bath' not in client.get('/api/scenes').json()


def test_demo_reuses_unsaved_room(client):
    assert client.post('/api/rooms',json={'id':'my-bath','name':'卫生间'}).is_success
    plan=client.post('/api/demo').json()
    assert next(o for o in plan['furniture'] if o['typeId']=='toilet')['roomId']=='my-bath'
    assert len(client.get('/api/rooms').json())==5


def test_demo_room_conflict_rolls_back(client):
    assert client.post('/api/rooms',json={'id':'master','name':'书房'}).is_success
    before=client.get('/api/rooms').json()
    assert client.post('/api/demo').status_code==409
    assert client.get('/api/rooms').json()==before
    assert client.get('/api/floor-plan').json()['version']==0


def test_layout(client):
    p=client.post('/api/demo').json()
    p['baseVersion']=p.pop('version')
    f=p['furniture'][0]
    f.update(x=3,y=2.5,rotation=90)
    assert client.put('/api/floor-plan',json=p).is_success
    p.update(baseVersion=2)
    f['deviceId']='bad'
    assert client.put('/api/floor-plan',json=p).status_code==422
    r=client.get('/api/furniture?category=lamp&roomId=living-room&q=客厅').json()[0]
    assert (r['deviceId'],r['x'],r['y'],r['rotation'])==('lamp-01',3,2.5,90)
    assert client.post('/api/furniture/import',json={'formatVersion':1,'baseVersion':2,'furniture':[r,r]}).status_code==422


@pytest.mark.parametrize('mode,status',[('normal','success'),('reject','failed'),('offline','failed'),('timeout','timeout')])
def test_command(client,mode,status):
    client.post('/api/demo')
    client.post('/api/devices/lamp-01/simulation?mode='+mode)
    path='/api/devices/lamp-01/commands'
    data={'requestId':'trial','capability':'power','value':True}
    assert client.post(path,json=data|{'value':5}).status_code==422
    assert client.post(path,json=data).status_code==202
    assert client.post(path,json=data).status_code==202
    assert client.post(path,json=data|{'value':False}).status_code==409
    time.sleep(2.15 if mode=='timeout' else .28)
    assert client.get('/api/commands/trial').json()['status']==status
    rows=client.get('/api/devices/lamp-01/state-logs').json()
    assert len(rows)==int(mode=='normal')


def test_failed_batch_preserves_devices_and_version(client):
    original = client.post('/api/demo').json()
    before = client.get('/api/devices').json()
    lamp = original['furniture'][0]
    batch = dict(formatVersion=1, baseVersion=original['version'], furniture=[
        lamp | dict(id='new-lamp', deviceId=None),
        lamp | dict(id='duplicate-binding'),
    ])
    assert client.post('/api/furniture/import', json=batch).status_code == 422
    assert client.get('/api/floor-plan').json() == original
    assert client.get('/api/devices').json() == before


def test_room_and_device_lifecycle(client):
    room = dict(id='study', name='书房')
    assert client.post('/api/rooms', json=room).is_success
    assert client.post('/api/rooms', json=room).status_code == 409
    assert room in client.get('/api/rooms').json()
    item = dict(id='desk', typeId='lamp', roomId='study', x=1, y=2)
    saved = client.post('/api/furniture?baseVersion=0', json=item).json()
    device = saved['furniture'][0]['deviceId']
    assert client.delete('/api/devices/'+device).status_code == 409
    assert client.delete('/api/furniture/desk?baseVersion=1').is_success
    assert client.delete('/api/devices/'+device).is_success
    assert client.delete('/api/devices/'+device).status_code == 404
    assert client.get('/api/devices').json()['devices'] == []


def test_scene(client):
    client.post('/api/demo')
    response=client.post('/api/scenes/home/runs',json={'requestId':'test'})
    assert response.status_code==202
    assert client.post('/api/scenes/home/runs',json={'requestId':'test'}).json() == response.json()
    assert client.post('/api/scenes/away/runs',json={'requestId':'test'}).status_code == 409
    for _ in range(45):
        r=client.get('/api/scene-runs/test').json()
        if r['status']!='pending':
            break
        time.sleep(.1)
    assert r['status']=='partial'
    assert {'success','skipped'}=={a['status'] for a in r['actions']}
    assert [a['position'] for a in r['actions']] == list(range(len(r['actions'])))
    assert len(client.get('/api/scene-runs').json()) == 1
    assert client.get('/api/scene-runs/not-found').status_code == 404


@pytest.mark.parametrize('mode,proceed,first_status,curtain_status',[
    ('timeout',False,'timeout','skipped'),
    ('timeout',True,'timeout','success'),
    ('reject',False,'failed','skipped'),
    ('takeover',False,'skipped','success'),
])
def test_scene_failure_policy(client,mode,proceed,first_status,curtain_status):
    assert client.post('/api/demo').is_success
    assert client.put('/api/scenes/home',json=dict(
        name='回家',room='客厅',opening=80,brightness=80,colorTemp=4200,
        delayMs=10,continueOnError=proceed)).is_success
    if mode=='takeover':
        assert client.post('/api/devices/lamp-01/takeover').is_success
    else:
        assert client.post('/api/devices/lamp-01/simulation?mode='+mode).is_success
    assert client.post('/api/scenes/home/runs',json={'requestId':'timeout-policy'}).status_code==202
    for _ in range(120):
        run=client.get('/api/scene-runs/timeout-policy').json()
        if run['status']!='pending':
            break
        time.sleep(.05)
    first,*rest=run['actions']
    assert first['device']=='lamp-01' and first['status']==first_status
    if mode=='timeout':
        assert '超时' in first['reason']
    assert any(a['device']=='lamp-01' for a in rest)
    assert all(a['status']=='skipped' for a in rest if a['device']=='lamp-01')
    assert any('opening' in a['action'] for a in rest)
    assert all(a['status']==curtain_status for a in rest if 'opening' in a['action'])
    assert run['status']==('partial' if curtain_status=='success' else 'failed')


def test_evening_sleep_and_away_device_associations(client):
    assert client.post('/api/demo').is_success
    devices=client.get('/api/devices').json()['devices']
    group={(d['room'],d['type']):d['id'] for d in devices}
    living=group['living-room','lamp']
    master=group['master','lamp']
    living_ac=group['living-room','ac']
    fridge=group['kitchen','fridge']
    targets={group['master','humidifier'],group['living-room','dehumidifier']}

    def run(key):
        response=client.post(f'/api/scenes/{key}/runs',json={'requestId':key+'-association'})
        assert response.status_code==202
        for _ in range(140):
            result=client.get('/api/scene-runs/'+response.json()['runId']).json()
            if result['status']!='pending':
                return result['actions']
            time.sleep(.05)
        pytest.fail('场景未完成')

    evening=run('evening')
    assert any(a['device']==living and a['action'].endswith('colorTemp = 3200') for a in evening)
    assert not any(a['device']==master for a in evening)
    sleep=run('sleep')
    assert any(a['device']==master and a['action'].endswith('brightness = 15') for a in sleep)
    assert any(a['device']==living and a['action'].endswith('power = False') for a in sleep)
    assert any(a['device']==living_ac and a['action'].endswith('power = False') for a in sleep)
    for curtains in (group['master','curtain'],group['living-room','curtain']):
        assert any(a['device']==curtains and a['action'].endswith('opening = 0') for a in sleep)
    assert all(a['status']=='success' for a in run('custom-bath'))
    targets.update(group['bath',kind] for kind in ('bath-heater','exhaust','towel-warmer'))
    away=run('away')
    assert not any(a['device']==fridge for a in away)
    assert targets <= {a['device'] for a in away if a['action'].endswith('power = False')}


def test_climate():
    env=dict(time=time.time(),season='夏季',indoor=32,outdoor=35,humidity=75,online=True)
    assert climate(env,{})[0][-1]==('temperature',26)
    assert climate(env|{'indoor':30,'humidity':55},{})[0][-1]==('temperature',27)
    assert climate(env|{'season':'冬季','indoor':20,'outdoor':20},{})[0]==[]
    assert climate(env|{'time':0},{})[0]==[]
    old=env|{'time':time.time()-135,'season':'冬季','indoor':9,'outdoor':-11,'humidity':84}
    assert climate(old,{})[0]==[]
    steps,reason=climate(old,{},allow_historical=True)
    assert steps==[('power',True),('mode','制热'),('temperature',22)]
    assert '沿用上次有效模拟采样' in reason
    assert climate(old|{'online':False},{},allow_historical=True)[0]==[]



def test_import_round_trip(client):
    plan = client.post('/api/demo').json()
    batch = client.get('/api/furniture/export').json()
    empty = dict(baseVersion=plan['version'], walls=plan['walls'], furniture=[])
    version = client.put('/api/floor-plan', json=empty).json()['version']
    restored = client.post('/api/furniture/import', json=batch | {'baseVersion': version}).json()
    assert restored['furniture'] == plan['furniture']
    assert restored['walls'] == plan['walls']


def test_socket_session(client):
    with client.websocket_connect('/ws/state') as ws:
        snapshot = ws.receive_json()
        assert snapshot['type'] == 'snapshot'
        client.post('/api/demo')
        event = ws.receive_json()
        assert event['type'] == 'layout.updated'
        assert event['eventId'] > snapshot['eventId']
    client.delete('/api/session')
    assert client.get('/api/floor-plan').status_code == 401


def test_manual_priority_and_resampling(client):
    lamp = dict(id='fixture', typeId='lamp', roomId='living-room', x=2, y=2)
    saved = client.put('/api/floor-plan', json=dict(baseVersion=0, walls=[], furniture=[lamp])).json()
    path = '/api/devices/' + saved['furniture'][0]['deviceId']
    sample = dict(season='夏季', indoor=32, outdoor=35, humidity=75, lux=80, online=True)
    assert client.post('/api/env/latest', json=sample | {'humidity': 110}).status_code == 422
    client.post('/api/env/latest', json=sample)
    client.put('/api/automation?enabled=true')

    def wait_for_power(expected):
        for _ in range(60):
            data = client.get('/api/devices').json()
            if data['devices'][0]['state']['power'] is expected:
                return
            time.sleep(.05)
        pytest.fail(str(data))

    wait_for_power(True)
    command = dict(requestId='manual', capability='power', value=False)
    assert client.post(path+'/commands', json=command).status_code == 202
    wait_for_power(False)
    client.post('/api/env/latest', json=sample)
    for _ in range(30):
        run = client.get('/api/scene-runs').json()[0]
        if run['status'] == 'skipped':
            break
        time.sleep(.05)
    assert run['status'] == 'skipped'
    assert '手动接管' in client.get('/api/scene-runs/'+run['id']).json()['actions'][0]['reason']
    client.post(path+'/simulation?mode=release')
    client.post('/api/env/latest', json=sample)
    wait_for_power(True)
    client.post('/api/env/latest', json=sample | {'lux': 600})
    wait_for_power(False)


def test_timed_and_persistent_device_takeover(client):
    from backend.app.data.db import db

    lamp=dict(id='fixture',typeId='lamp',roomId='living-room',x=2,y=2)
    saved=client.put('/api/floor-plan',json=dict(baseVersion=0,walls=[],furniture=[lamp])).json()
    did=saved['furniture'][0]['deviceId']
    path='/api/devices/'+did
    sample=dict(season='夏季',indoor=32,outdoor=35,humidity=75,lux=80,online=True)
    client.post('/api/env/latest',json=sample)
    client.put('/api/automation?enabled=true')

    def wait_device(power):
        deadline=time.monotonic()+5
        while time.monotonic()<deadline:
            snap=client.get('/api/devices').json()
            device=snap['devices'][0]
            if device['state']['power'] is power and all(cmd['status']!='pending' for cmd in snap['commands']):
                return device
            time.sleep(.05)
        pytest.fail('设备未达到预期状态')

    def manual_off(request_id):
        response=client.post(path+'/commands',json=dict(requestId=request_id,capability='power',value=False))
        assert response.status_code==202
        return wait_device(False)

    wait_device(True)
    timed=manual_off('timed-takeover')
    assert 115 <= timed['hold']-time.time() <= 120 and not timed['hold_pinned']
    with db(write=True) as c:
        c.execute('UPDATE devices SET hold=? WHERE id=?',(time.time()-1,did))
    recovered=wait_device(True)
    assert recovered['hold']==0 and not recovered['hold_pinned']

    assert client.post(path+'/takeover').is_success
    pinned=manual_off('pinned-takeover')
    assert pinned['hold_pinned'] and pinned['hold']==0
    response=client.post('/api/scenes/home/runs',json={'requestId':'pinned-scene'})
    assert response.status_code==202
    for _ in range(45):
        run=client.get('/api/scene-runs/pinned-scene').json()
        if run['status']!='pending':
            break
        time.sleep(.08)
    assert run['status']=='skipped'
    assert run['actions'][0]['reason']=='手动接管中'
    assert all(a['status']=='skipped' for a in run['actions'])
    assert client.post(path+'/release').is_success
    resumed=wait_device(True)
    assert not resumed['hold_pinned'] and resumed['hold']==0


def test_presence_and_drying(client):
    plan = client.post('/api/demo').json()
    ac = next(o['deviceId'] for o in plan['furniture'] if o['typeId']=='ac')
    sample = dict(season='夏季',indoor=27,outdoor=30,humidity=75,lux=80,online=True)
    assert client.post('/api/env/latest',json=sample).is_success
    assert client.get('/api/env/latest').json().get('occupied') is None
    assert client.post('/api/env/latest',json=sample|{'occupied':'false'}).status_code==422
    assert client.post('/api/env/latest',json=sample|{'occupied':True}).is_success
    assert client.put('/api/automation?enabled=true').is_success

    def states():
        for _ in range(120):
            runs = client.get('/api/scene-runs').json()
            if runs and runs[0]['status']!='pending':
                assert runs[0]['status']=='success', runs[0]
                return {d['id']:d['state'] for d in client.get('/api/devices').json()['devices']}
            time.sleep(.05)
        pytest.fail('自动调节未完成')

    def update(**values):
        assert client.post('/api/env/latest',json=sample|{'occupied':True}|values).is_success
        return states()

    dry = states()
    assert dry[ac]['power'] and dry[ac]['mode']=='除湿' and dry['lamp-01']['power']
    assert update(humidity=70)[ac]['mode']=='除湿'
    assert not update(humidity=65)[ac]['power']
    assert not update(humidity=70)[ac]['power']
    hot = update(indoor=32,outdoor=35)
    assert hot[ac]['power'] and hot[ac]['mode']=='制冷' and hot[ac]['temperature']==26
    assert update(occupied=False,online=False)==hot
    away = update(occupied=False)
    fridge = next(o['deviceId'] for o in plan['furniture'] if o['typeId']=='fridge')
    assert away[fridge]==hot[fridge] and away[fridge]['power']
    assert all(not s['power'] for k,s in away.items() if 'power' in s and k!=fridge)
    assert all(away[k]==v for k,v in hot.items() if 'opening' in v)
    assert '无人' in client.get('/api/scene-runs').json()[0]['explanation']
    assert update(season='冬季',indoor=14,outdoor=5)[ac]['mode']=='制热'

    cmd = dict(requestId='hold-lamp', capability='power', value=True)
    assert client.post('/api/devices/lamp-01/commands',json=cmd).status_code==202
    for _ in range(40):
        if client.get('/api/commands/hold-lamp').json()['status']=='success':
            break
        time.sleep(.05)
    else:
        pytest.fail('手动开灯未确认')
    assert client.post('/api/env/latest',json=sample|{'occupied':False}).is_success
    for _ in range(80):
        run = client.get('/api/scene-runs').json()[0]
        if run['status']!='pending':
            break
        time.sleep(.05)
    assert run['status']=='partial'
    actions = client.get('/api/scene-runs/'+run['id']).json()['actions']
    assert any(a['status']=='skipped' and '手动接管' in a['reason'] for a in actions)
    final = {d['id']:d['state'] for d in client.get('/api/devices').json()['devices']}
    assert final['lamp-01']['power'] and not final[ac]['power']


def test_add_template_by_configuration(tmp_path, monkeypatch):
    import json
    import shutil
    from backend.app.data import db as storage

    shutil.copytree(storage.ROOT / 'sql', tmp_path / 'sql')
    cfg = storage.config()
    light = next(t for t in cfg['furniture'] if t['id'] == 'lamp')
    cfg['furniture'].append(light | dict(id='desk-lamp', name='台灯'))
    folder = tmp_path / 'backend/config'
    folder.mkdir(parents=True)
    (folder / 'home.json').write_text(json.dumps(cfg), encoding='utf8')
    monkeypatch.setattr(storage, 'ROOT', tmp_path)
    monkeypatch.setenv('HOME_DB', str(tmp_path / 'demo.sqlite'))
    with TestClient(main.app) as c:
        c.post('/api/session', json=initial_accounts()['admin'])
        assert c.get('/api/furniture-types').json()['furniture'][-1]['name'] == '台灯'
        item = dict(id='fixture', typeId='desk-lamp', roomId='living-room', x=1, y=2)
        plan = c.put('/api/floor-plan', json=dict(baseVersion=0, walls=[], furniture=[item])).json()
        assert plan['furniture'][0]['deviceId'].startswith('lamp-')
        assert c.get('/api/devices').json()['devices'][0]['state']['brightness'] == 80


def test_manual_sample_deadline(monkeypatch):
    from backend.app.policy import scenes
    monkeypatch.setattr(scenes,'now',lambda:1000)
    env=dict(time=700,season='夏季',indoor=32,outdoor=35,humidity=75,online=True)
    assert climate(env,{},allow_historical=True)[0]
    for age in (301,86400):
        steps,reason=climate(env|{'time':1000-age},{},allow_historical=True)
        assert not steps and '5 分钟' in reason
    assert climate(env|{'time':940},{})[0]
    assert not climate(env|{'time':939},{})[0]


def test_new_appliances_in_balcony(client):
    assert client.post('/api/rooms',json={'id':'balcony','name':'阳台'}).is_success
    kinds=['washer','purifier','smart-tv','floor-lamp','nightstand','bookcase','bench','rug']
    layout={'baseVersion':0,'walls':[],'furniture':[
        dict(id=k,typeId=k,roomId='balcony',x=i+1,y=2) for i,k in enumerate(kinds)]}
    saved=client.put('/api/floor-plan',json=layout).json()
    assert client.get('/api/floor-plan').json()==saved
    for item in saved['furniture'][:4]:
        did=item['deviceId']
        assert client.post(f'/api/devices/{did}/commands',json={
            'capability':'power','value':True,'requestId':item['id']}).status_code==202
    deadline=time.monotonic()+3
    while time.monotonic()<deadline:
        devices=client.get('/api/devices').json()['devices']
        if len(devices)==4 and all(d['room']=='balcony' and d['state']['power'] for d in devices):
            return
        time.sleep(.05)
    pytest.fail('新增智能设备开机未确认')


def test_bathroom_controls(client):
    assert client.post('/api/rooms',json={'id':'bath','name':'卫生间'}).is_success
    controls={'water-heater':('temperature',50),'bath-heater':('mode','换气'),
              'exhaust':('fan','高速'),'smart-toilet':('mode','座圈加热'),
              'towel-warmer':('power',True),'mirror-light':('brightness',60)}
    plan={'baseVersion':0,'walls':[],'furniture':[
        dict(id=k,typeId=k,roomId='bath',x=i+1,y=2) for i,k in enumerate(controls)]}
    items=client.put('/api/floor-plan',json=plan).json()['furniture']
    for item in items:
        key=item['typeId']
        cap,value=controls[key]
        url=f"/api/devices/{item['deviceId']}/commands"
        if key=='water-heater':
            assert client.post(url,json=dict(requestId='bad-temp',capability=cap,value=66)).status_code==422
        assert client.post(url,json=dict(requestId=key,capability=cap,value=value)).status_code==202
    deadline=time.monotonic()+4
    while time.monotonic()<deadline:
        devices=client.get('/api/devices').json()['devices']
        if len(devices)==6 and all(d['state'][controls[d['furnitureId']][0]]==controls[d['furnitureId']][1] for d in devices):
            return
        time.sleep(.05)
    pytest.fail('卫浴设备调节未确认')


def test_custom_scene(client):
    items=[dict(id=k,typeId=k,roomId='living-room',x=i+1,y=2) for i,k in enumerate(['exhaust','towel-warmer'])]
    layout=client.put('/api/floor-plan',json=dict(baseVersion=0,walls=[],furniture=items)).json()
    fan,towel=[o['deviceId'] for o in layout['furniture']]
    path='/api/custom-scenes/custom-bath'
    step=dict(device=fan,capability='power',value=True,delayMs=0)
    scene=dict(name='洗浴',continueOnError=False,steps=[step,dict(step,capability='fan',value='高速',delayMs=120),dict(step,device=towel)])
    for invalid in ([],[dict(step,value=1)],[dict(step,delayMs=1)],[dict(step,capability='missing')]):
        assert client.put(path,json=dict(scene,steps=invalid)).status_code==422
    assert client.put(path,json=scene).is_success
    assert client.put(path,json=dict(scene,name='洗浴模式')).is_success
    main.init()
    assert client.get('/api/scenes').json()['custom-bath']['name']=='洗浴模式'
    start='/api/scenes/custom-bath/runs'
    before=time.monotonic()
    assert client.post(start,json={'requestId':'bath'}).status_code==202
    for _ in range(100):
        run=client.get('/api/scene-runs/bath').json()
        if run['status']!='pending':
            break
        time.sleep(.05)
    assert run['status']=='success'
    assert time.monotonic()-before>=.6
    assert [a['device'] for a in run['actions']]==[fan,fan,towel]
    assert client.put('/api/floor-plan',json=dict(baseVersion=layout['version'],walls=[],furniture=[])).is_success
    assert client.post(start,json={'requestId':'missing'}).status_code==409
    assert client.delete('/api/custom-scenes/home').status_code==404
    assert client.delete(path).is_success
    assert client.post(start,json={'requestId':'deleted'}).status_code==404
    assert client.get('/api/scene-runs/bath').json()['status']=='success'
