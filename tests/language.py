"""Edge E3 checks on an isolated demo household, without external API calls."""
import json
import os
import tempfile
from pathlib import Path

from browser import server, sign_in, expect, sync_playwright, root


def check():
    for key in ('HOME_LLM_URL', 'HOME_LLM_API_KEY', 'DEEPSEEK_API_KEY'):
        os.environ.pop(key, None)
    # Keep this test offline even when launch.py reads a developer's .env.
    os.environ['HOME_LLM_URL'] = 'http://localhost'
    with tempfile.TemporaryDirectory() as folder, server(folder) as (url, password), sync_playwright() as pw:
        accounts = json.loads((Path(folder) / 'test.initial-accounts.json').read_text(encoding='utf8'))
        browser = pw.chromium.launch(channel='msedge')
        page = browser.new_page(viewport={'width': 1366, 'height': 768})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url)
        sign_in(page, password)

        def button(name):
            return page.get_by_role('button', name=name, exact=True)

        def parse(text):
            page.get_by_label('控制语句', exact=True).fill(text)
            button('解析指令').click()

        button('载入演示家庭').click()
        button('语句控制').click()
        dialog = page.get_by_role('dialog')
        expect(dialog).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        samples = dialog.locator('.language-samples button')
        expect(samples).to_have_count(4)
        for sample in samples.all():
            sample.click()
            button('解析指令').click()
            expect(button('确认执行')).to_be_visible()
            button('取消').click()
        parse('把客厅空调调到26度')
        expect(dialog).to_contain_text('26 °C')
        expect(dialog).to_contain_text('本地关键词解析')
        assert not page.request.get(url+'/api/devices').json()['commands']
        (root/'runtime').mkdir(exist_ok=True)
        page.screenshot(path=str(root/'runtime'/'e3-preview.png'))
        button('取消').click()
        expect(button('确认执行')).to_have_count(0)
        parse('打开灯')
        expect(dialog).to_contain_text('匹配到多台设备')
        dialog.get_by_role('button', name='客厅 · 客厅灯').click()
        expect(button('确认执行')).to_be_visible()
        button('确认执行').click()
        expect(dialog).to_contain_text('执行成功')
        expect(dialog).to_contain_text('admin')
        parse('开门')
        expect(dialog.get_by_role('status')).to_contain_text('专用面板')
        expect(button('确认执行')).to_have_count(0)
        page.keyboard.press('Escape')
        expect(dialog).not_to_be_visible()
        for role in ('member', 'guest'):
            p = browser.new_page(viewport={'width': 1366, 'height': 768})
            p.goto(url)
            sign_in(p, accounts[role]['password'], role)
            entry = p.get_by_role('button', name='语句控制', exact=True)
            if role == 'guest':
                expect(p.get_by_role('heading', name='设备状态')).to_be_visible()
                expect(entry).to_have_count(0)
                continue
            entry.click()
            p.get_by_label('仅本地解析').check()
            p.get_by_label('控制语句', exact=True).fill('关闭客厅灯')
            p.get_by_role('button', name='解析指令').click()
            p.get_by_role('button', name='确认执行').click()
            expect(p.get_by_role('dialog')).to_contain_text('执行成功')
            expect(p.get_by_role('dialog')).to_contain_text('member')
        assert not errors, errors
        browser.close()
        print('PASS E3 preview, cancel, choices, operators, restricted commands, guest UI')


if __name__ == '__main__':
    check()
