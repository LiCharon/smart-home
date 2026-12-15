import json
import os
import secrets
from tempfile import NamedTemporaryFile

from ..data import members
from ..data.db import database_path, db
from ..policy.access import password_hash

ROLES = ('admin', 'member', 'guest')


def initial_accounts_path():
    path = database_path()
    return path.with_name(f'{path.stem}.initial-accounts.json')


def initial_accounts():
    path = initial_accounts_path()
    if path.exists():
        return json.loads(path.read_text(encoding='utf8'))

    suffixes = secrets.SystemRandom().sample(range(10_000), len(ROLES))
    accounts = {
        role: {'username': role, 'password': f'qiju{suffix:04d}'}
        for role, suffix in zip(ROLES, suffixes)
    }
    write_local_json(path, accounts)
    return accounts


def write_local_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode='w', encoding='utf8', dir=path.parent, delete=False) as output:
        temp_path = output.name
        json.dump(value, output, ensure_ascii=False, indent=2)
        output.write('\n')
    try:
        os.replace(temp_path, path)
    finally:
        if os.path.exists(temp_path):
            os.unlink(temp_path)


def seed_accounts():
    with db(write=True) as c:
        if members.exists(c):
            return
        accounts = initial_accounts()
        for role in ROLES:
            account = accounts[role]
            members.create(c, account['username'], password_hash(account['password']), role)
