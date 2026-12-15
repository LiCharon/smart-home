"""Exercise login, inventory and JSON round trips with an isolated household."""
import json
import shutil
import tempfile
from pathlib import Path
from browser import server, sync_playwright, root, expect


def check():
    with tempfile.TemporaryDirectory() as folder, server(folder) as (url,password), sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge')
        page=browser.new_page(viewport={'width':1366,'height':768})
        page.set_default_timeout(10000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        rows=page.locator('tbody tr')
        upload=page.get_by_label('导入 JSON',exact=True)

        def hit(name):
            page.get_by_role('button',name=name,exact=True).first.click()

        def plan():
            return page.request.get(url+'/api/floor-plan').json()

        def send(payload):
            upload.set_input_files({'name':'items.json','mimeType':'application/json','buffer':payload})

        def shot(name):
            page.screenshot(path=str(root/'runtime'/(name+'.png')))

        page.goto(url)
        field=page.get_by_label('家庭口令',exact=True)
        field.wait_for()
        shot('entry')
        assert page.request.get(url+'/api/floor-plan').status==401
        field.fill('wrong')
        hit('显示口令')
        expect(field).to_have_attribute('type','text')
        hit('进入我的家')
        expect(page.get_by_role('alert')).to_contain_text('口令错误')
        expect(field).to_have_attribute('type','password')
        field.fill(password)
        hit('进入我的家')
        hit('清单')
        hit('打开物品清单与导入导出')
        expect(page.locator('.stockEmpty')).to_contain_text('还没有布放物品')
        hit('去工作台布放')
        hit('载入演示家庭')
        hit('物品清单')
        expect(rows).to_have_count(17)
        initial=plan()
        shot('inventory')
        hit('智能设备 9')
        expect(rows).to_have_count(9)
        page.get_by_label('按房间筛选').select_option('living-room')
        page.get_by_label('按类别筛选').select_option('lamp')
        search=page.get_by_placeholder('搜索物品名称')
        search.fill('不存在')
        expect(rows).to_have_count(0)
        search.fill(' 客厅灯 ')
        expect(rows).to_have_count(1)
        with page.expect_download() as download:
            hit('导出 JSON')
        data=json.loads(download.value.path().read_bytes())
        assert data['furniture']==initial['furniture']
        with page.expect_download() as filtered:
            hit('导出筛选结果')
        subset=filtered.value.path().read_bytes()
        lamp=next(o for o in data['furniture'] if o['deviceId']=='lamp-01')
        assert json.loads(subset)['furniture']==[lamp]
        shot('inventory-filter')
        rows.locator('.stateLink').click()
        expect(page.locator('.deviceHead h2')).to_have_text('客厅灯')
        hit('物品清单')
        expect(rows).to_have_count(1)
        send(b'not-json')
        expect(page.get_by_role('alert')).to_contain_text('JSON 格式错误')
        send(json.dumps(data).encode())
        hit('取消')
        assert plan()==initial
        send(json.dumps(data).encode())
        hit('确认追加')
        expect(page.get_by_role('alert')).to_contain_text('编号重复')
        assert plan()==initial
        hit('定位编辑')
        expect(page.get_by_label('名称',exact=True)).to_have_value('客厅灯')
        page.locator('.bubble [title="删除"]').click()
        hit('清单')
        hit('打开物品清单与导入导出')
        expect(upload).to_be_disabled()
        hit('清除筛选')
        expect(rows).to_have_count(16)
        page.locator('nav').get_by_text('平面图',exact=True).click()
        hit('保存布局')
        hit('物品清单')
        send(subset)
        hit('确认追加')
        expect(page.get_by_role('status')).to_contain_text('已导入 1 件')
        expect(rows).to_have_count(17)
        assert plan()['furniture'][-1]==lamp
        assert plan()['walls']==initial['walls']
        page.set_viewport_size({'width':1600,'height':900})
        shot('inventory-import')
        page.get_by_title('退出登录').click()
        field.wait_for()
        assert page.request.get(url+'/api/floor-plan').status==401
        assert not errors,errors
        browser.close()
        print('PASS login, logout, empty, filters, export, control, duplicate rollback, draft guard, import and binding')


def configured_lamp():
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        project=Path(folder)
        shutil.copy(root/'launch.py',project)
        for part in ['backend/app','backend/config','sql','frontend/dist']:
            shutil.copytree(root/part,project/part)
        config=project/'backend/config/home.json'
        data=json.loads(config.read_text(encoding='utf8'))
        source=next(t for t in data['furniture'] if t['id']=='lamp')
        data['furniture'].append(source|dict(id='desk-lamp',name='台灯',width=0.32))
        config.write_text(json.dumps(data),encoding='utf8')
        with server(folder,project) as (url,password):
            browser=pw.chromium.launch(channel='msedge')
            page=browser.new_page(viewport={'width':1366,'height':768})
            page.set_default_timeout(8000)
            page.goto(url)
            page.locator('input').first.fill(password)
            page.get_by_role('button',name='进入我的家').click()
            page.get_by_role('button',name='设备',exact=True).click()
            page.get_by_title('拖放或点击添加台灯').click()
            page.get_by_role('button',name='保存布局').click()
            page.get_by_role('switch').click()
            expect(page.get_by_role('switch')).to_have_attribute('aria-checked','true')
            page.get_by_role('button',name='物品清单').click()
            expect(page.locator('tbody tr')).to_contain_text('台灯')
            expect(page.locator('tbody tr')).to_contain_text('0.32')
            assert page.locator('tbody img').evaluate('img=>img.naturalWidth>0')
            browser.close()
            print('PASS config-only desk lamp, placement, power, icon and size')


if __name__=='__main__':
    check()
    configured_lamp()
