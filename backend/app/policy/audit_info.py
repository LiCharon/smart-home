"""Build human-readable audit fields from approved actions, never request bodies."""
from ..data import equipment, members, settings
from ..data.db import db, config

LABELS={'brightness':'亮度','colorTemp':'色温','temperature':'目标温度','mode':'模式','fan':'风速','opening':'开度'}
ROLES={'admin':'管理员','member':'普通成员','guest':'访客'}


def describe(c,path,method):
    parts=path.removeprefix('/api/').split('/')
    if parts[0]=='guest' and len(parts)>1:
        parts=parts[1:]
    area,key,op=(parts+['',''])[:3]
    if area=='language' and key in ('preview','confirm'):
        return '设备','语句预览' if key=='preview' else '语句控制',''
    if area=='devices':
        target=next((d['name'] for d in equipment.devices(c) if d['id']==key),key)
        action={'commands':'控制设备','takeover':'持续接管','release':'解除接管','simulation':'模拟设备反馈'}.get(op,'删除设备')
        return '设备',action,target
    if area=='members':
        account=next((m['username'] for m in members.all_members(c) if str(m['id'])==key),key)
        if op=='access':
            return '访客授权','撤销授权' if method=='DELETE' else '设置授权',account
        return '成员','重置密码' if op=='password' else '修改权限' if key else '创建账号',account
    if area in ('scene-runs','audit','my-audit','guest','commands','furniture') and method=='GET':
        return '其他','尝试查看',{'scene-runs':'场景记录','audit':'家庭操作记录','my-audit':'个人操作记录',
                'commands':'命令详情','guest':'访客设备','furniture':'物品清单'}[area]
    if area in ('custom-scenes','scenes'):
        name=settings.current(c)['scenes'].get(key,{}).get('name',key)
        return '场景','执行场景' if op=='runs' else '删除场景' if method=='DELETE' else '保存场景',name
    if area=='house-controls':
        return '敏感操作','操作门锁' if key=='door' else '操作总闸','入户门' if key=='door' else '家庭总闸'
    if area in ('floor-plan','demo','rooms','furniture'):
        return '户型',{'floor-plan':'保存布局','demo':'载入演示家庭','rooms':'添加房间'}.get(area,
                '导入物品' if key=='import' else {'PUT':'修改物品','POST':'新增物品','DELETE':'移除物品'}.get(method,'操作物品')),key
    if area in ('automation','env','furniture-types'):
        return '配置',{'automation':'修改自动调节','env':'提交环境读数','furniture-types':'修改模板'}[area],key
    return '其他','尝试访问' if method=='GET' else '其他操作',area


def command(req,did,body):
    with db() as c:
        device=next((d for d in equipment.devices(c) if d['id']==did),None)
    if not device:
        return
    cap=body.capability
    if cap=='power' and type(body.value)==bool:
        req.state.audit['action']='开启' if body.value else '关闭'
    elif cap in LABELS and (type(body.value)==int or body.value in (config()['capabilities'][device['type']].get(cap) or [])):
        req.state.audit['action']=f"{LABELS[cap]} {device['state'].get(cap,'—')} → {str(body.value)[:32]}"


def layout_summary(old,new):
    before={o['id']:o for o in old['furniture']}
    after={o['id']:o for o in new['furniture']}
    changes=[]
    for label,items,keys in [('新增',after,after.keys()-before.keys()),('移除',before,before.keys()-after.keys()),
            ('调整',after,{k for k in before.keys()&after.keys() if before[k]!=after[k]})]:
        if keys:
            changes.append(f'{label} {len(keys)} 件（'+ '、'.join(items[k]['name'] for k in sorted(keys)[:4])+'）')
    if old['walls']!=new['walls']:
        changes.append('墙体变更')
    return '，'.join(changes) or '布局未变化'
