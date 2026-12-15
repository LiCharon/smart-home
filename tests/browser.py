"""Run after building frontend. Requires Playwright and the local Edge browser."""
import os
import json
import socket
import subprocess
import tempfile
import time
from pathlib import Path
from contextlib import contextmanager
from urllib.request import urlopen
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
python=root/('backend/.venv/Scripts/python.exe' if os.name=='nt' else 'backend/.venv/bin/python')


def sign_in(page, password, username='admin'):
    page.get_by_label('成员账号', exact=True).fill(username)
    page.get_by_label('账号密码', exact=True).fill(password)
    page.get_by_role('button', name='进入我的家', exact=True).click()


@contextmanager
def server(folder, project=root):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=str(sock.getsockname()[1])
    url='http://127.0.0.1:'+port
    database=Path(folder)/'test.sqlite'
    env=dict(os.environ,HOME_DB=str(database),HOME_DEMO='1',HOME_PORT=port)
    executable=python
    if os.name=='nt':
        executable=subprocess.check_output([python,'-c','import sys; print(sys._base_executable)'],text=True).strip()
        env['PYTHONPATH']=str(root/'backend/.venv/Lib/site-packages')
    proc=subprocess.Popen([executable,'launch.py'],env=env,cwd=project,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                urlopen(url+'/api/health',timeout=.5).close()
                break
            except OSError:
                time.sleep(.1)
        credentials=json.loads(database.with_suffix('.initial-accounts.json').read_text(encoding='utf8'))
        yield url,credentials['admin']['password']
    finally:
        proc.terminate()
        proc.wait()


def check():
    with sync_playwright() as pw,tempfile.TemporaryDirectory() as folder:
        browser=pw.chromium.launch(channel=os.getenv('CHANNEL','msedge'))
        page=browser.new_page(viewport={'width':1366,'height':768})
        page.set_default_timeout(6000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        def hit(name):
            page.get_by_role('button',name=name,exact=True).first.click()
        def shot(n):
            page.screenshot(path=str(root/'runtime'/f'{n}.png'))
        def login(url,pwd):
            nonlocal page
            page.close()
            page=browser.new_page(viewport={'width':1366,'height':768})
            page.set_default_timeout(7000)
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(url)
            sign_in(page, pwd)
            page.locator('.map, .dashboard').first.wait_for()
            if page.locator('.dashboard').count():
                hit('平面图')
        (root/'runtime').mkdir(exist_ok=True)
        with server(folder) as (url,pwd):
            login(url,pwd)
            hit('画墙')
            for x,y in [(1,1),(5,1),(5,4),(1,4),(1,1)]:
                pos=page.locator('.map').evaluate('(e,[x,y])=>{let p=new DOMPoint(x,y).matrixTransform(e.getScreenCTM());return [p.x,p.y]}',[x,y])
                page.mouse.click(*pos)
            page.keyboard.press('Escape')
            assert page.locator('line').count()==4
            assert '12.00 m²' in page.locator('header').inner_text()
            for title in ['沙发','吊灯','空调']:
                hit('家具' if title=='沙发' else '设备')
                page.get_by_title('拖放或点击添加'+title,exact=True).click()
            hit('保存布局')
            page.get_by_role('switch').first.wait_for()
            page.reload()
            hit('平面图')
            sw=page.get_by_role('switch').first
            expect(sw).to_have_attribute('aria-checked','false')
            sw.click()
            expect(sw).to_have_attribute('aria-checked','true')
            assert page.locator('line').count()==4
            print('PASS layout, power, reload')
        with server(folder) as (url,pwd):
            login(url,pwd)
            expect(page.get_by_role('switch').first).to_have_attribute('aria-checked','true')
            print('PASS restart')
        with tempfile.TemporaryDirectory() as demo,server(demo) as (url,pwd):
            login(url,pwd)
            hit('载入演示家庭')
            expect(page.locator('.appliance')).to_have_count(14)
            expect(page.locator('.quick')).to_contain_text('客厅灯')
            hit('控制与历史')
            page.locator('.stepper button').last.wait_for()
            page.get_by_role('switch').first.wait_for()
            durations=[]
            for i in range(20):
                t=time.perf_counter()
                page.get_by_role('switch').first.click()
                page.wait_for_function("""v=>document.querySelector('[role=switch]').getAttribute('aria-checked')===v""",arg='true' if i%2==0 else 'false')
                page.locator('.stepper button').last.wait_for()
                durations.append(time.perf_counter()-t)
            print('local 20 max seconds',max(durations))
            shot('layout')
            hit('三维空间')
            page.locator('.pin').first.wait_for(timeout=20000)
            page.wait_for_timeout(1400)
            shot('3d')
            hit('场景与环境')
            hit('提交环境读数')
            page.get_by_text('最近采样',exact=False).wait_for()
            hit('睡眠')
            page.get_by_text('成功 · 设备确认',exact=True).first.wait_for()
            page.wait_for_timeout(2400)
            shot('scene')
            hit('物品清单')
            assert page.locator('tbody tr').count()==42
            print('PASS 3D, environment, scenes, inventory')
            hit('平面图')
            hit('编辑布局')
            for i in range(8):
                hit('家具')
                page.get_by_title('拖放或点击添加餐椅',exact=True).click()
            assert page.locator('g[data-id]').count()==50
            hit('保存布局')
            page.get_by_role('switch').first.wait_for()
            timings=[]
            cdp=page.context.new_cdp_session(page)
            cdp.send('Network.enable')
            cdp.send('Network.setCacheDisabled',{'cacheDisabled':True})
            for i in range(5):
                page.reload(wait_until='domcontentloaded')
                page.wait_for_function("document.querySelectorAll('.appliance').length===14&&!!document.querySelector('[role=switch]')")
                timings.append(page.evaluate("performance.now()"))
            print('dashboard cards ready ms',timings)
            hit('平面图')
            expect(page.locator('g[data-id]')).to_have_count(50)
            print('50 items',page.evaluate('''()=>new Promise(resolve=>{
              let count=0,begin=performance.now(),prev=begin,worst=0
              const animate=t=>{
                document.querySelector('.map').dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:count%2===0?10:-10}))
                worst=Math.max(worst,t-prev);prev=t;count++
                if(t-begin<10000)requestAnimationFrame(animate)
                else resolve({fps:count*1000/(t-begin),worstMs:worst})
              }
              requestAnimationFrame(animate)
            })'''))
        assert not errors,errors
        browser.close()


if __name__=='__main__':
    check()
