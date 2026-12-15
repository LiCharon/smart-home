from .db import config, dump, load, require


def current(c):
    cfg = config()
    templates = {template['id']: template for template in cfg['furniture']}
    for row in c.execute('SELECT kind,id,value FROM configuration_overrides'):
        group = templates if row['kind'] == 'template' else cfg['scenes']
        if row['id'] in group:
            group[row['id']].update(load(row['value']))
    return cfg


def save(c, kind, key, values):
    cfg = current(c)
    entries = {t['id']: t for t in cfg['furniture']} if kind == 'template' else cfg['scenes']
    require(key in entries, '配置不存在', 404)
    c.execute(
        'INSERT INTO configuration_overrides VALUES(?,?,?) '
        'ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value', (kind, key, dump(values)),
    )
    return entries[key] | values
