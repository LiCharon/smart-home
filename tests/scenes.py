"""Check the scenes screen against a temporary demo household in Edge."""
import tempfile
from browser import server, sync_playwright, root, expect


def check():
    with tempfile.TemporaryDirectory() as folder, server(folder) as (url, password), sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge')
        page = browser.new_page(viewport={'width':1366,'height':768})
        page.set_default_timeout(10000)
        errors = []
        page.on('pageerror', lambda e:errors.append(str(e)))
        history = page.get_by_label('执行记录',exact=True)
        outcome = page.locator('.progressLine strong')
        auto = page.get_by_label('采样时自动调节灯光与空调')

        def hit(name):
            page.get_by_role('button', name=name, exact=True).first.click()

        def shot(name):
            page.screenshot(path=str(root/'runtime'/('scene-'+name+'.png')),full_page=True)

        def sample():
            hit('提交环境读数')
            expect(page.locator('.draftNotice')).to_have_count(0)
            page.get_by_text('最近采样', exact=False).wait_for()

        def latest():
            return page.request.get(url+'/api/env/latest').json()

        def lamp():
            ds=page.request.get(url+'/api/devices').json()['devices']
            return next(d for d in ds if d['id']=='lamp-01')['state']['power']

        page.goto(url)
        page.locator('input').first.fill(password)
        hit('进入我的家')
        hit('载入演示家庭')
        hit('场景与环境')
        expect(page.locator('.noRuns')).to_contain_text('暂无执行记录')
        hit('冬日清晨')
        assert not latest()
        page.get_by_label('湿度 %').fill('101')
        hit('提交环境读数')
        assert not latest()
        hit('夏日傍晚')
        sample()
        assert latest()['indoor']==32
        hit('回家')
        expect(outcome).to_have_text('执行中')
        expect(page.get_by_role('button',name='离家',exact=True)).to_be_disabled()
        expect(outcome).to_have_text('成功')
        expect(page.locator('.basis')).to_contain_text('目标 26°C')
        expect(page.locator('.steps')).to_contain_text('空调 · 设为 26 °C')
        expect(page.locator('.result.success')).to_have_count(6)
        first=history.input_value()
        shot('home')
        page.get_by_label('读数有效').uncheck()
        sample()
        hit('睡眠')
        expect(outcome).to_have_text('部分完成')
        expect(page.locator('.result.skipped')).to_contain_text('环境读数缺失')
        expect(page.locator('.result.success')).to_have_count(3)
        shot('skip')
        history.select_option(first)
        expect(page.locator('.basis')).to_contain_text('目标 26°C')
        hit('查看最新记录')
        expect(outcome).to_have_text('部分完成')
        hit('离家')
        expect(outcome).to_have_text('执行中')
        expect(outcome).to_have_text('成功',timeout=16000)
        assert not lamp()
        hit('夏日傍晚')
        page.get_by_label('室内 °C').fill('27')
        page.get_by_label('室外 °C').fill('33')
        page.get_by_label('湿度 %').fill('60')
        sample()
        hit('回家')
        expect(page.locator('.basis')).to_contain_text('滞回带')
        expect(outcome).to_have_text('部分完成')
        assert lamp()
        hit('春日午后')
        sample()
        expect(page.locator('.luxBands [aria-current=true]')).to_contain_text('关灯')
        auto.click()
        expect(auto).to_be_checked()
        expect(page.locator('.basis')).to_contain_text('照度 600')
        expect(outcome).to_have_text('成功')
        assert not lamp()
        hit('冬日清晨')
        sample()
        expect(page.locator('.basis')).to_contain_text('启动制热')
        expect(outcome).to_have_text('成功')
        assert not lamp()
        hit('夏日傍晚')
        sample()
        expect(page.locator('.basis')).to_contain_text('照度 80')
        expect(outcome).to_have_text('成功')
        assert lamp()
        hit('家庭首页')
        page.get_by_role('switch',name='客厅灯开关',exact=True).click()
        expect(page.get_by_role('switch',name='客厅灯开关',exact=True)).to_have_attribute('aria-checked','false')
        hit('场景与环境')
        expect(page.locator('.held')).to_contain_text('客厅灯')
        sample()
        expect(page.locator('.result.skipped').first).to_contain_text('手动接管中')
        expect(outcome).to_have_text('跳过')
        expect(page.locator('.autoReason')).to_contain_text('跳过')
        assert not lamp()
        page.set_viewport_size({'width':1600,'height':900})
        shot('override')
        auto.click()
        expect(auto).not_to_be_checked()
        assert not errors,errors
        browser.close()
        print('PASS scenes, input validation, dynamic target, invalid sample, history, automation, manual override')


if __name__=='__main__':
    check()
