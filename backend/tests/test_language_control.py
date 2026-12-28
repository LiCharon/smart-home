"""E3 regression tests using the real control service and a fake provider."""
import json
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.app import main
from backend.app.control.bootstrap import initial_accounts
from backend.app.control.house_controls import read_password
from backend.app.language import intents
from backend.app.language import provider, router


@pytest.fixture
def client(tmp_path, monkeypatch):
    for name in ('DEEPSEEK_API_KEY', 'HOME_LLM_URL', 'HOME_LLM_API_KEY', 'HOME_LLM_MODEL'):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv('HOME_DB', str(tmp_path / 'house.sqlite'))
    monkeypatch.setattr(main, 'DEMO', True)
    with TestClient(main.app) as client:
        assert client.post('/api/language/preview', json={'text': '打开客厅灯'}).status_code == 401
        assert client.post('/api/session', json=initial_accounts()['admin']).is_success
        assert client.post('/api/demo').is_success
        yield client


def preview(client, text):
    return client.post('/api/language/preview', json={'text': text})


def wait_for(client, command_id):
    for _ in range(60):
        result = client.get('/api/commands/' + command_id).json()
        if result['status'] != 'pending':
            return result
        time.sleep(0.05)
    pytest.fail('command did not finish')


def test_keyword_preview_has_no_effect_until_confirmed(client):
    result = preview(client, '请把客厅的空调调到 26 度')
    assert result.status_code == 200, result.text
    parsed = result.json()
    assert (parsed['room'], parsed['action'], parsed['parameter'], parsed['source']) == (
        '客厅', '设定温度', '26 °C', 'keywords')
    assert client.get('/api/devices').json()['commands'] == []
    data = {'token': parsed['token']}
    submitted = client.post('/api/language/confirm', json=data)
    assert submitted.status_code == 202, submitted.text
    command_id = submitted.json()['id']
    assert client.post('/api/language/confirm', json=data).json()['id'] == command_id
    assert wait_for(client, command_id)['status'] == 'success'
    matching = [d for d in client.get('/api/devices').json()['devices']
                if d['type'] == 'ac' and d['room'] == 'living-room']
    assert matching[0]['state']['temperature'] == 26
    assert len(client.get('/api/devices').json()['commands']) == 1


def test_invalid_or_unsupported_commands(client):
    for text in ('把客厅空调调到99度', '打开育儿温湿度计', '不要打开客厅灯',
                 '打开客厅灯然后关闭客厅灯', '打开客厅灯和主卧灯', '把客厅灯亮度调到0%',
                 '打开门锁', '关闭电力总闸', '密码12345678打开客厅灯', '给我查询客厅灯状态'):
        assert preview(client, text).status_code == 422, text
    assert client.get('/api/devices').json()['commands'] == []


def test_confirmation_is_session_bound_and_expires(client, monkeypatch):
    token = preview(client, '打开客厅灯').json()['token']
    assert client.post('/api/language/confirm', json={'token': 'x' + token}).status_code == 409
    expired = router.now() + router.preview_ttl + 1
    with monkeypatch.context() as clock:
        clock.setattr(router, 'now', lambda: expired)
        assert client.post('/api/language/confirm', json={'token': token}).status_code == 409
    assert client.delete('/api/session').is_success
    assert client.post('/api/session', json=initial_accounts()['admin']).is_success
    assert client.post('/api/language/confirm', json={'token': token}).status_code == 409


def test_live_layout_revalidated(client):
    token = preview(client, '打开客厅灯').json()['token']
    current = client.get('/api/floor-plan').json()
    current['baseVersion'] = current.pop('version')
    lamp = next(f for f in current['furniture'] if f['name'] == '客厅灯')
    lamp['name'] = '新客厅灯'
    assert client.put('/api/floor-plan', json=current).is_success
    assert client.post('/api/language/confirm', json={'token': token}).status_code == 409


def test_compatible_provider_and_fallback(client, monkeypatch):
    monkeypatch.setenv('DEEPSEEK_API_KEY', 'separate-test-key')
    monkeypatch.setenv('HOME_LLM_URL', 'https://mock.example/v1/chat/completions')
    monkeypatch.setenv('HOME_LLM_API_KEY', 'test-only-marker')
    monkeypatch.setenv('HOME_LLM_MODEL', 'test-model')
    real_client = httpx.AsyncClient

    def model_reply(request):
        assert request.headers['authorization'] == 'Bearer test-only-marker'
        sent = json.loads(request.content)
        assert sent['model'] == 'test-model'
        prompt_data = json.loads(sent['messages'][1]['content'])
        assert prompt_data['devices'][0]['device'] == '1'
        assert 'test-only-marker' not in request.content.decode()
        return httpx.Response(200, json={'choices': [{'message': {'content': json.dumps({
            'room': '客厅', 'device': '1', 'action': 'opening', 'parameter': 50,
        })}}]})

    def stub(handler):
        monkeypatch.setattr(provider.httpx, 'AsyncClient',
                            lambda **kwargs: real_client(transport=httpx.MockTransport(handler), **kwargs))

    stub(model_reply)
    result = preview(client, '能把客厅窗帘拉到一半吗')
    assert result.status_code == 200, result.text
    assert result.json()['source'] == 'model'
    assert result.json()['parameter'] == '50%'
    assert 'test-only-marker' not in result.text
    submitted = client.post('/api/language/confirm', json={'token': result.json()['token']})
    assert wait_for(client, submitted.json()['id'])['status'] == 'success'

    def timeout(request):
        raise httpx.ReadTimeout('test timeout')

    stub(timeout)
    assert preview(client, '关闭客厅窗帘').json()['source'] == 'keywords'


@pytest.mark.parametrize('finish_reason, content, expected', [
    ('stop', '{"room":"客厅","device":"1","action":"temperature","parameter":26}', 'model'),
    ('stop', '   ', 'keywords'),
    ('length', '{"room":"客厅","device":"1","action":"temperature","parameter":27}', 'keywords'),
])
def test_deepseek_default_request_and_fallback(client, monkeypatch, finish_reason, content, expected):
    monkeypatch.setenv('DEEPSEEK_API_KEY', 'deepseek-test-key')
    real_client = httpx.AsyncClient
    requests = []

    def reply(request):
        requests.append(request.url)
        assert str(request.url) == 'https://api.deepseek.com/chat/completions'
        assert request.headers['Authorization'] == 'Bearer deepseek-test-key'
        body = json.loads(request.content)
        assert body['model'] == 'deepseek-flash'
        assert body['thinking'] == {'type': 'disabled'}
        assert body['response_format'] == {'type': 'json_object'}
        assert body['max_tokens'] == 256
        assert body['stream'] is False
        assert '"parameter":26' in body['messages'][0]['content']
        return httpx.Response(200, json={'choices': [{
            'finish_reason': finish_reason, 'message': {'content': content},
        }]})

    monkeypatch.setattr(provider.httpx, 'AsyncClient',
                        lambda **kwargs: real_client(transport=httpx.MockTransport(reply), **kwargs))
    data = preview(client, '把客厅空调调到26度').json()
    assert len(requests) == 1
    assert data['source'] == expected
    assert data['parameter'] == '26 °C'



def confirm(client, token):
    return client.post('/api/language/confirm', json={'token': token})


def test_member_operator_audit_and_guest_denied(client):
    accounts = initial_accounts()
    assert client.post('/api/session', json=accounts['member']).is_success
    token = preview(client, '打开客厅灯').json()['token']
    result = confirm(client, token)
    assert result.status_code == 202
    command = wait_for(client, result.json()['id'])
    assert command['operator'] == 'member' and command['status'] == 'success'
    lamp = next(d for d in client.get('/api/devices').json()['devices'] if d['id'] == 'lamp-01')
    assert lamp['hold'] > time.time()
    log = client.get('/api/my-audit', params={'category': '设备', 'q': '语句控制'}).json()
    assert any(row['command_id'] == command['id'] and row['target'] == '客厅灯'
               and row['result'] == 'success' for row in log)
    assert client.post('/api/session', json=accounts['guest']).is_success
    assert preview(client, '关客厅灯').status_code == 403
    assert confirm(client, token).status_code == 403
    assert client.post('/api/session', json=accounts['admin']).is_success
    assert confirm(client, token).status_code == 409
    audit = client.get('/api/audit').json()
    assert any(r['path'] == '/api/language/confirm' and r['username'] == 'member'
               and r['status'] == 202 for r in audit)
    assert '打开客厅灯' not in str(audit)


def test_power_interlock(client, monkeypatch):
    token = preview(client, '打开客厅灯').json()['token']
    assert client.put('/api/house-controls/breaker',
                      json={'enabled': False, 'password': read_password('breaker')}).is_success
    async def forbidden(*args):
        pytest.fail('must not send an offline request')
    monkeypatch.setattr(router, 'model_intent', forbidden)
    assert preview(client, '打开客厅灯').status_code == 409
    assert confirm(client, token).status_code == 409
    assert not client.get('/api/devices').json()['commands']


def test_ambiguity_requires_selection(client, monkeypatch):
    current = client.get('/api/floor-plan').json()
    current['baseVersion'] = current.pop('version')
    current['furniture'].append(dict(id='extra', typeId='floor-lamp', roomId='living-room',
                                     name='沙发落地灯', x=2, y=2))
    assert client.put('/api/floor-plan', json=current).is_success
    async def forbidden(*args):
        pytest.fail('ambiguous or local-only request reached model')
    monkeypatch.setattr(router, 'model_intent', forbidden)
    choices = preview(client, '打开客厅灯').json()['choices']
    assert len(choices) == 2
    assert len(preview(client, '打开灯').json()['choices']) == 6
    args = dict(text='打开客厅灯', selection='wrong', localOnly=True)
    assert client.post('/api/language/preview', json=args).status_code == 409
    args['selection'] = next(d['id'] for d in choices if d['name'] == '沙发落地灯')
    result = client.post('/api/language/preview', json=args).json()
    assert result['device'] == '沙发落地灯'
    assert wait_for(client, confirm(client, result['token']).json()['id'])['device'] == args['selection']


def test_full_catalog(client):
    extra = ['water-heater', 'smart-toilet',
             'washer', 'purifier', 'smart-tv']
    plan = client.get('/api/floor-plan').json()
    plan['baseVersion'] = plan.pop('version')
    plan['furniture'].extend(dict(id='new-'+k, typeId=k, roomId='bath', x=i+1, y=1)
                             for i, k in enumerate(extra))
    assert client.put('/api/floor-plan', json=plan).is_success
    checks = [
        ('把主卧灯光调暗到30%', 'brightness', 30), ('把客厅空调调到26度', 'temperature', 26),
        ('把客厅窗帘打开一半', 'opening', 50), ('打开主卧加湿器', 'power', True),
        ('关闭客厅除湿器', 'power', False), ('打开厨房冰箱', 'power', True),
        ('打开洗衣机', 'power', True), ('打开空气净化器', 'power', True),
        ('打开智能电视', 'power', True), ('热水器调到45度', 'temperature', 45),
        ('浴霸切到换气', 'mode', '换气'), ('排气扇风速调到高速', 'fan', '高速'),
        ('打开电热毛巾架', 'power', True), ('智能马桶调成座圈加热', 'mode', '座圈加热')]
    assert len(checks) == len(intents.OPERATIONS)
    for text, cap, value in checks:
        response = preview(client, text)
        assert response.is_success, (text, response.text)
        result = confirm(client, response.json()['token'])
        command = wait_for(client, result.json()['id'])
        assert command['status'] == 'success' and command['capability'] == cap
        assert json.loads(command['value']) == value
    assert preview(client, '把热水器调到66度').status_code == 422


def test_model_cannot_overrule_explicit_action(client, monkeypatch):
    async def wrong(text, pool, rules):
        return intents.Intent(room='客厅', device=pool[0].id, action='power', parameter=False)
    monkeypatch.setattr(router, 'model_intent', wrong)
    parsed = preview(client, '打开客厅灯').json()
    assert parsed['source'] == 'keywords' and parsed['parameter'] == '打开'
    assert not client.get('/api/devices').json()['commands']




def test_model_only_phrase_and_provider_outage(client, monkeypatch):
    monkeypatch.setenv('DEEPSEEK_API_KEY', 'test-only')
    real_client = httpx.AsyncClient
    replies = iter([
        httpx.Response(200, json={'choices': [{'message': {'content': json.dumps(
            dict(room='客厅', device='1', action='brightness', parameter=35))}}]}),
        httpx.Response(429, json={'error': 'limited'}),
        httpx.Response(200, content=b'not-json'),
        httpx.Response(200, json={'choices': [{'message': {'content': json.dumps(
            dict(room='主卧', device='1', action='brightness', parameter=999))}}]}),
    ])
    def send(request):
        context = json.loads(json.loads(request.content)['messages'][1]['content'])
        assert len(context['devices']) == 1 and context['devices'][0]['room'] == '客厅'
        return next(replies)
    monkeypatch.setattr(provider.httpx, 'AsyncClient',
                        lambda **kw: real_client(transport=httpx.MockTransport(send), **kw))
    phrase = '客厅灯调成百分之三十五亮度'
    assert client.post('/api/language/preview', json={'text': phrase, 'localOnly': True}).status_code == 422
    parsed = preview(client, phrase).json()
    assert parsed['source'] == 'model' and parsed['parameter'] == '35%'
    for _ in range(3):
        assert preview(client, '打开客厅灯').json()['source'] == 'keywords'
    assert not client.get('/api/devices').json()['commands']


def test_failures_preserve_last_confirmed_state(client):
    for mode, expected in [('reject', 'failed'), ('offline', 'failed'), ('timeout', 'timeout')]:
        assert client.post('/api/devices/lamp-01/simulation?mode='+mode).is_success
        token = preview(client, '打开客厅灯').json()['token']
        command = wait_for(client, confirm(client, token).json()['id'])
        assert command['status'] == expected
        audit = client.get('/api/audit', params={'category': '设备', 'result': expected}).json()
        assert any(r['command_id'] == command['id'] and r['detail'] == command['reason'] for r in audit)
        lamp = next(d for d in client.get('/api/devices').json()['devices'] if d['id'] == 'lamp-01')
        assert not lamp['state']['power']


def test_local_phrasing(client):
    for phrase in ('打开客厅灯光', '请帮忙打开客厅灯', '可以帮忙打开客厅灯吗？'):
        result = client.post('/api/language/preview', json={'text': phrase, 'localOnly': True})
        assert result.status_code == 200, phrase
        assert result.json()['parameter'] == '打开'


def test_wrong_model_without_full_keyword_match(client, monkeypatch):
    async def wrong(text, pool, rules):
        action, value = ('brightness', 65) if '亮度' in text else ('power', False)
        return intents.Intent(room=pool[0].room, device=pool[0].id, action=action, parameter=value)

    monkeypatch.setattr(router, 'model_intent', wrong)
    for phrase in ('客厅灯现在亮着吗？', '客厅灯开着没', '客厅灯亮度是多少',
                   '劳驾打开客厅灯', '劳驾开一下客厅灯', '客厅空调调成二十六度',
                   '把客厅灯亮度调整到35%', '客厅灯调成百分之三十五亮度'):
        result = preview(client, phrase)
        assert result.status_code == 422, (phrase, result.json().get('parameter'))
        assert 'token' not in result.json()
    for phrase in ('请帮忙打开客厅灯', '帮我开一下客厅灯'):
        result = preview(client, phrase).json()
        assert (result['source'], result['parameter']) == ('keywords', '打开')
    assert not client.get('/api/devices').json()['commands']
