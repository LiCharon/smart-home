"""Preview and confirm one language command through the existing control service."""
import base64
import hashlib
import hmac
import re
import secrets
from uuid import uuid4

from fastapi import APIRouter, Request
from pydantic import Field, ValidationError

from ..control import service
from ..data.db import Error, now, require
from ..policy.layout import Id, Model
from .intents import (LABELS, Instruction, Intent, candidates, catalog, is_query, keyword_intent,
                      matches_request, normalize, validate)
from .provider import model_intent


router = APIRouter(prefix='/api/language')
signing_key = secrets.token_bytes(32)
preview_ttl = 120


class Preview(Model):
    member_id: int
    intent: Intent
    binding: Id
    room_id: Id
    name: str
    kind: str
    request_id: Id
    expires: float


class Confirmation(Model):
    token: str = Field(min_length=1, max_length=2048)


def signature(body, session):
    return hmac.new(signing_key, session.encode() + b'.' + body.encode('ascii'), hashlib.sha256).hexdigest()


def seal(preview, session):
    body = base64.urlsafe_b64encode(preview.model_dump_json().encode()).decode()
    return body + '.' + signature(body, session)


def unseal(token, session):
    body, _, proof = token.partition('.')
    require(body.isascii() and proof.isascii() and hmac.compare_digest(signature(body, session), proof),
            '确认凭据不匹配，请重新解析', 409)
    try:
        preview = Preview.model_validate_json(base64.urlsafe_b64decode(body))
    except ValidationError:
        raise Error('确认凭据无效，请重新解析', 409) from None
    require(now() <= preview.expires, '确认已过期，请重新解析', 409)
    return preview


@router.post('/preview')
async def preview_command(body: Instruction, request: Request):
    session = request.cookies.get('session')
    require(session, '请重新登录', 401)
    text = normalize(body.text)
    require(not re.search(r'门锁|入户门|开门|关门|锁门|解锁|总闸|电闸|断电|密码|口令|密钥|sk-|[0-9]{7}', text),
            '门锁和总闸请使用专用面板。请勿输入密码或密钥')
    require(not re.search(r'温湿度计|传感器', text), '传感器只读，请在设备面板查看')
    require(not re.search(r'不|别|禁止|取消|然后|同时|并且|再|以及|顺便|[和与及、;]|查询|多少|是否|了吗|状态',
                          text.replace('能不能', '')),
            '请使用单一、肯定的控制指令')
    require(len(re.findall(r'打开|开启|关掉|关闭|开机|关机|调到|设为|调成|拉开|拉上', text)) <= 1,
            '每次只能执行一个动作')
    require(not is_query(text), '查询设备状态请使用设备面板')
    rooms, devices, rules = catalog()
    pool = candidates(text, rooms, devices)
    if body.selection is not None:
        pool = [d for d in pool if d.id == body.selection]
        require(pool, '所选设备已变化，请重新解析', 409)
    if len(pool) > 1:
        return {'choices': [{'id': d.id, 'room': d.room, 'name': d.name} for d in pool]}
    # The model may interpret an action, but may not choose between targets.
    try:
        local = keyword_intent(text, pool)
    except Error:
        local = None
    if local:
        validate(local, pool, rules)
    intent = None if body.localOnly else await model_intent(body.text, pool, rules)
    if intent is not None:
        try:
            validate(intent, pool, rules)
        except Error:
            intent = None
    if local and intent and (local != intent or type(local.parameter) is not type(intent.parameter)):
        intent = None
    if intent and not local:
        require(matches_request(text, pool[0], intent), '解析结果与指令不一致，请明确操作和目标值')
    source = 'model' if intent else 'keywords'
    intent = intent or local
    require(intent, '未识别到明确动作，请写明设备和目标值，例如“把客厅空调调到26度”')
    device = validate(intent, pool, rules)
    preview = Preview(member_id=request.state.member['id'], intent=intent, binding=device.binding,
                      room_id=device.room_id, name=device.name,
                      kind=device.kind, request_id=uuid4().hex, expires=now()+preview_ttl)
    label, unit = LABELS[intent.action]
    value = intent.parameter
    return {
        'room': device.room,
        'device': device.name,
        'action': label,
        'parameter': ('打开' if value else '关闭') if type(value) is bool else f'{value}{unit}',
        'source': source,
        'token': seal(preview, session),
        'expiresIn': preview_ttl,
    }


@router.post('/confirm', status_code=202)
async def confirm_command(body: Confirmation, request: Request):
    session = request.cookies.get('session')
    require(session, '请重新登录', 401)
    preview = unseal(body.token, session)
    require(preview.member_id == request.state.member['id'], '当前成员已变化，请重新解析', 409)
    _, devices, rules = catalog()
    intent = preview.intent
    target = [d for d in devices if d.id == intent.device]
    require(target and target[0].room == intent.room, '房间或设备已变化，请重新解析', 409)
    device = validate(intent, target, rules)
    require((device.binding, device.room_id, device.name, device.kind) ==
            (preview.binding, preview.room_id, preview.name, preview.kind),
            '设备位置或绑定已变化，请重新解析', 409)
    label, unit = LABELS[intent.action]
    value = intent.parameter
    setting = ('开启' if value else '关闭') if type(value) is bool else f'{label} {value}{unit}'
    request.state.audit.update(action=f'语句控制 · {setting}', target=device.name)
    command, _ = service.submit(device.id, intent.action, intent.parameter, preview.request_id,
                                member_id=preview.member_id)
    request.state.audit['command_id'] = command['id']
    return {'id': command['id'], 'status': command['status']}
