"""Verify confirmed controls and history in the floor plan and 3D view."""
import tempfile
from browser import server, sync_playwright, root, expect


def check():
    with tempfile.TemporaryDirectory() as folder, server(folder) as (url, password), sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge')
        page = browser.new_page(viewport={'width':1366,'height':768})
        page.set_default_timeout(8000)
        errors = []
        page.on('pageerror', lambda e:errors.append(str(e)))
        panel = page.locator('.controlDesk aside').last
        history = panel.get_by_label('历史指标')
        mode = panel.get_by_label('模拟回报')

        def hit(name):
            page.get_by_role('button', name=name, exact=True).first.click()

        def select(index):
            page.locator('.deviceRow button:first-child').nth(index).click()

        def shot(name):
            page.screenshot(path=str(root/'runtime'/('device-'+name+'.png')))

        def logs():
            return page.request.get(url+'/api/devices/lamp-01/state-logs?capability=brightness').json()

        page.goto(url)
        page.locator('input').first.fill(password)
        hit('进入我的家')
        hit('载入演示家庭')
        hit('控制与历史')
        expect(panel).to_contain_text('暂无确认记录')
        panel.get_by_role('switch').click()
        expect(panel.get_by_role('switch')).to_have_attribute('aria-checked','true')
        history.select_option('brightness')
        slider = panel.get_by_role('slider',name='亮度')
        expect(slider).to_be_enabled()
        rect = slider.bounding_box()
        x,y = rect['x'],rect['y']+rect['height']/2
        before = len(logs())
        page.mouse.move(x+.8*rect['width'],y)
        page.mouse.down()
        page.mouse.move(x+.32*rect['width'],y,steps=9)
        expect(panel).to_contain_text('预览')
        assert len(logs()) == before
        page.mouse.up()
        expect(panel.locator('.trend circle')).to_have_count(1)
        assert len(logs()) == before+1
        for key in ['增加brightness','增加brightness','减少brightness','增加brightness']:
            hit(key)
        expect(panel.locator('.trend circle')).to_have_count(5)
        expect(slider).to_be_enabled()
        shot('lamp')
        previous=slider.input_value()
        mode.select_option('reject')
        expect(mode).to_have_value('reject')
        hit('增加brightness')
        expect(panel).to_contain_text('设备拒绝')
        expect(slider).to_have_value(previous)
        assert len(logs())==5
        mode.select_option('normal')
        expect(mode).to_have_value('normal')
        hit('重试上次操作')
        expect(panel.locator('.trend circle')).to_have_count(6)
        expect(slider).to_be_enabled()
        mode.select_option('offline')
        expect(panel.get_by_role('switch')).to_be_disabled()
        expect(slider).to_be_disabled()
        mode.select_option('normal')
        expect(slider).to_be_enabled()
        hit('结束手动接管')
        expect(panel.locator('.takeover')).to_have_count(0)
        select(1)
        hit('制热')
        expect(panel.get_by_text('制热',exact=True)).to_have_attribute('aria-pressed','true')
        hit('高')
        expect(panel.get_by_text('高',exact=True)).to_have_attribute('aria-pressed','true')
        history.select_option('mode')
        panel.locator('summary').click()
        expect(panel.locator('details b')).to_have_text('制热')
        shot('ac')
        select(2)
        hit('半开')
        expect(panel.get_by_role('slider')).to_have_value('50')
        hit('三维空间')
        page.locator('.pin').first.wait_for(timeout=20000)
        hit('全开')
        expect(panel.get_by_role('slider')).to_have_value('100')
        expect(panel.locator('.trend circle')).to_have_count(2)
        expect(panel.get_by_role('slider')).to_be_enabled()
        boxes = [pin.bounding_box() for pin in page.locator('.pin').all()]
        assert len(boxes)==9
        for i,a in enumerate(boxes):
            for b in boxes[:i]:
                assert (a['x']+a['width']<=b['x'] or b['x']+b['width']<=a['x'] or
                        a['y']+a['height']<=b['y'] or b['y']+b['height']<=a['y'])
        shot('curtain')
        hit('平面图')
        select(3)
        expect(panel.get_by_role('slider')).to_have_count(0)
        expect(panel.get_by_role('switch')).to_have_count(0)
        expect(panel.locator('.reading')).to_have_count(2)
        assert not errors,errors
        browser.close()
        print('PASS drag, single submit, history, rejection, retry, offline, takeover, HVAC, curtains, sensor')


if __name__=='__main__':
    check()
