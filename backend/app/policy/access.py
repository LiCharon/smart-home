import hashlib
import re
import secrets
from typing import Literal

Role = Literal['admin', 'member', 'guest']
CONTROL = re.compile(r'/api/(devices/[^/]+/(commands|release|takeover)|scenes/[^/]+/runs|language/(preview|confirm))')
DUMMY_HASH = f'{"0" * 32}:{"0" * 128}'


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt),
                            n=2**16, r=8, p=2, maxmem=96 * 1024 * 1024)
    return f'{salt}:{digest.hex()}'


def verify(password, stored):
    stored = stored or DUMMY_HASH
    return secrets.compare_digest(password_hash(password, stored.split(':')[0]), stored)


def allowed(role, method, path):
    if role == 'admin':
        return True
    if role == 'guest':
        return (method == 'GET' and path == '/api/guest/devices') or (
            method=='POST' and re.fullmatch(r'/api/guest/devices/[^/]+/commands',path) is not None)
    if method in ('GET', 'HEAD'):
        return not (path in ('/api/members', '/api/furniture/export')
                    or path.startswith(('/api/members/', '/api/audit')))
    if method == 'PUT' and path == '/api/house-controls/door':
        return True
    return method == 'POST' and CONTROL.fullmatch(path) is not None
