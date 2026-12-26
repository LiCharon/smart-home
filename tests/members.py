"""Exercise account management and the three role-specific views in Edge."""
import secrets
import tempfile

from browser import root, expect, server, sign_in, sync_playwright


def check_layout(page, *, wide):
    title, create, members, audit = [
        page.get_by_role('heading', name=name, exact=True)
        for name in ('成员管理','创建账号','家庭成员','最近操作')
    ]
    boxes = [title.bounding_box(), *(heading.locator('..').bounding_box() for heading in (create, members)),
             audit.locator('../..').bounding_box()]
    assert all(boxes)
    title_box, create_box, member_box, audit_box = boxes
    assert title_box['y'] < create_box['y'] < member_box['y']
    assert abs(create_box['x'] - member_box['x']) < 1
    if wide:
        assert abs(member_box['y'] - audit_box['y']) < 1
        assert member_box['x'] + member_box['width'] < audit_box['x']
        assert abs(create_box['width'] - (audit_box['x'] + audit_box['width'] - member_box['x'])) < 1
    else:
        assert member_box['y'] + member_box['height'] < audit_box['y']
        assert abs(member_box['width'] - audit_box['width']) < 1
        assert page.evaluate('document.documentElement.scrollWidth === innerWidth')


def check():
    with tempfile.TemporaryDirectory() as folder, server(folder) as (url, admin_password), sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge')
        admin = browser.new_page(viewport={'width':1366,'height':768})
        resident = browser.new_page()
        guest = browser.new_page()
        errors = []
        for page in (admin, resident, guest):
            page.set_default_timeout(7000)
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(url)
        assert guest.request.get(url+'/api/guest/devices').status == 401

        sign_in(admin, admin_password)
        admin.get_by_role('button', name='成员管理', exact=True).click()
        expect(admin.get_by_role('heading', name='成员管理')).to_be_visible()
        check_layout(admin, wide=True)
        admin.set_viewport_size({'width':390,'height':844})
        check_layout(admin, wide=False)
        admin.set_viewport_size({'width':1366,'height':768})
        password = secrets.token_urlsafe(16)
        for username, role in (('resident','member'), ('visitor','guest')):
            admin.get_by_label('成员账号', exact=True).fill(username)
            admin.get_by_label('初始密码').fill(password)
            admin.get_by_label('角色', exact=True).first.select_option(role)
            admin.get_by_role('button', name='创建成员').click()
            expect(admin.get_by_role('heading', name=username, exact=True)).to_be_visible()
        admin.get_by_role('button', name='平面图', exact=True).click()
        admin.get_by_role('button', name='载入演示家庭').click()
        admin.get_by_role('button', name='家庭配置', exact=True).click()
        expect(admin.get_by_role('heading', name='物品模板')).to_be_visible()
        expect(admin.get_by_role('heading', name='预设场景')).to_be_visible()

        admin.get_by_role('button',name='成员管理',exact=True).click()
        visitor=admin.get_by_role('article').filter(has=admin.get_by_role('heading',name='visitor',exact=True))
        visitor.get_by_role('button',name='设备授权').click()
        panel=admin.get_by_role('dialog')
        panel.get_by_label('留宿访客房间').select_option('second')
        expect(panel.get_by_label('次卧吊灯权限')).to_have_value('control')
        expect(panel.get_by_label('授权有效期')).to_have_value('72')
        panel.get_by_role('button',name='普通访客 · 24 小时').click()
        expect(panel.get_by_label('次卧吊灯权限')).to_have_value('')
        expect(panel.get_by_label('授权有效期')).to_have_value('24')
        panel.get_by_label('授权有效期').select_option('8')
        panel.get_by_label('客厅窗帘权限').select_option('view')
        admin.set_viewport_size({'width':390,'height':844})
        assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth')
        admin.set_viewport_size({'width':1366,'height':768})
        admin.screenshot(path=str(root/'runtime'/'p1-access.png'))
        panel.get_by_role('button',name='保存授权').click()
        expect(panel).to_have_count(0)
        sign_in(guest,password,'visitor')
        expect(guest.locator('.guestDevices li')).to_have_count(6)
        expect(guest.locator('.guestDevices')).not_to_contain_text('卧室')
        lamp=guest.get_by_role('switch',name='客厅灯开关')
        lamp.click()
        expect(lamp).to_have_attribute('aria-checked','true')
        guest.screenshot(path=str(root/'runtime'/'p1-guest.png'),full_page=True)
        sign_in(resident, password, 'resident')
        expect(resident.get_by_role('button', name='家庭首页', exact=True)).to_be_visible()
        expect(resident.get_by_role('button', name='成员管理', exact=True)).to_have_count(0)
        expect(resident.get_by_role('button', name='编辑布局', exact=True)).to_have_count(0)
        resident.get_by_role('button', name='场景与环境', exact=True).click()
        expect(resident.get_by_role('heading', name='环境读数', exact=True)).to_be_visible()
        expect(resident.get_by_role('button', name='提交环境读数')).to_have_count(0)
        assert resident.request.put(url+'/api/floor-plan', data={}).status == 403
        resident.get_by_role('button', name='离家', exact=True).click()
        expect(resident.get_by_text('操作者 resident', exact=True)).to_be_visible()

        expect(guest.get_by_text('离家期间仅可查看').first).to_be_visible()
        resident.get_by_role('button',name='操作记录',exact=True).click()
        expect(resident.get_by_role('heading',name='我的操作记录')).to_be_visible()
        expect(resident.locator('.auditTable')).not_to_contain_text('visitor')
        expect(guest.get_by_role('heading', name='设备状态', exact=True)).to_be_visible()
        expect(guest.locator('.guestDevices li').first).to_be_visible()
        expect(guest.get_by_role('switch')).to_have_count(0)
        assert guest.request.get(url+'/api/scene-runs').status == 403

        admin.get_by_role('button', name='成员管理', exact=True).click()
        row = admin.get_by_role('article').filter(has=admin.get_by_role('heading', name='resident', exact=True))
        row.get_by_label('允许登录').uncheck()
        row.get_by_role('button', name='保存权限').click()
        expect(admin.get_by_role('status').filter(has_text='成员权限已保存')).to_be_visible()
        check_layout(admin, wide=True)
        with admin.expect_response('**/api/audit'):
            admin.get_by_role('button', name='刷新记录').click()
        expect(admin.get_by_text('停用 · 普通成员 resident',exact=True)).to_be_visible()
        visitor.get_by_role('button',name='设备授权').click()
        admin.once('dialog',lambda d:d.accept())
        panel.get_by_role('button',name='撤销授权').click()
        expect(guest.get_by_text('暂无授权设备，请联系管理员。')).to_be_visible()
        check_layout(admin, wide=True)
        admin.set_viewport_size({'width':390,'height':844})
        check_layout(admin, wide=False)
        expect(resident.get_by_label('成员账号', exact=True)).to_be_visible(timeout=10000)
        admin.set_viewport_size({'width':1366,'height':768})
        admin.get_by_role('button', name='操作记录', exact=True).click()
        expect(admin.get_by_text('开启 客厅灯',exact=True)).to_be_visible()
        admin.screenshot(path=str(root/'runtime'/'p1-audit.png'))
        admin.locator('select[name=category]').select_option(label='设备')
        admin.get_by_label('搜索记录').fill('客厅灯')
        admin.get_by_role('button',name='查询',exact=True).click()
        expect(admin.locator('.auditTable tbody tr')).to_have_count(1)
        admin.get_by_role('button',name='重置',exact=True).click()
        admin.get_by_text('执行场景 离家',exact=True).click()
        admin.get_by_role('button',name='查看逐步回执').click()
        expect(admin.locator('.basis')).to_contain_text('离家')
        admin.get_by_role('button',name='门锁与总闸',exact=True).click()
        admin.get_by_label('电力总闸密码').fill('00000000')
        dialogs=[]
        def cancel(dialog):
            dialogs.append(dialog.message)
            dialog.dismiss()
        admin.once('dialog',cancel)
        admin.get_by_role('button',name='切断电力').click()
        assert dialogs and '切断全屋电力' in dialogs[0]
        assert admin.request.get(url+'/api/house-controls').json()['breaker']
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    check()
    print('member browser checks passed')
