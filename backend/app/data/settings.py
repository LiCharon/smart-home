from .db import config, dump, load, require


def current(c):
    cfg = config()
    templates = {template['id']: template for template in cfg['furniture']}
    for row in c.execute('SELECT kind,id,value FROM configuration_overrides'):
        group = templates if row['kind'] == 'template' else cfg['scenes']
        if row['id'] in group:
            group[row['id']].update(load(row['value']))
    for row in c.execute("SELECT id,config FROM scenes WHERE id GLOB 'custom-*'"):
        cfg['scenes'][row['id']] = load(row['config'])
    return cfg


def delete_custom(c, key):
    c.execute('DELETE FROM scenes WHERE id=?',(key,))


def save_custom(c, key, values):
    c.execute('INSERT INTO scenes VALUES(?,?) ON CONFLICT(id) DO UPDATE SET config=excluded.config',
              (key, dump(values)))


def save(c, kind, key, values):
    cfg = current(c)
    entries = {t['id']: t for t in cfg['furniture']} if kind == 'template' else cfg['scenes']
    require(key in entries, '配置不存在', 404)
    c.execute(
        'INSERT INTO configuration_overrides VALUES(?,?,?) '
        'ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value', (kind, key, dump(values)),
    )
    return entries[key] | values
