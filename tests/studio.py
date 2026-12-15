"""Exercise the integrated editor against an isolated server and temporary database."""
import tempfile
from math import hypot
from browser import server, sync_playwright, root, expect, sign_in


def check():
    with tempfile.TemporaryDirectory() as folder, server(folder) as (url, password), sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge')
        context = browser.new_context(viewport={'width': 1366, 'height': 768})
        page = context.new_page()
        page.set_default_timeout(8000)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))

        def hit(name):
            page.get_by_role('button', name=name, exact=True).first.click()

        def shot(name):
            page.wait_for_timeout(550)
            page.screenshot(path=str(root/'runtime'/('studio-'+name+'.png')))

        def click_point(x, y):
            point = page.locator('.map').evaluate("""(el,[x,y])=>{
              const pt=new DOMPoint(x,y).matrixTransform(el.getScreenCTM())
              return [pt.x,pt.y]
            }""", [x,y])
            page.mouse.click(*point)

        def read_plan():
            return page.request.get(url+'/api/floor-plan').json()

        page.goto(url)
        sign_in(page, password)
        page.locator('.map').wait_for()
        shot('empty')
        hit('载入演示家庭')
        page.get_by_role('switch').first.wait_for()
        initial = read_plan()
        assert len(initial['furniture']) == 42
        hit('编辑布局')
        page.locator('canvas').wait_for()
        shot('editor')
        templates = page.request.get(url+'/api/furniture-types').json()['furniture']
        for tab, smart in [('家具', False), ('设备', True)]:
            hit(tab)
            wanted = [t['name'] for t in templates if bool(t.get('deviceType')) == smart]
            assert page.locator('.library button b').all_text_contents() == wanted
        hit('家具')
        page.get_by_placeholder('搜索家具').fill('窗')
        expect(page.locator('.library button b')).to_have_text(['窗户'])
        hit('设备')
        expect(page.get_by_title('拖放或点击添加窗帘', exact=True)).to_be_visible()
        page.locator('.areas summary').click()
        area = page.locator('.areas button').filter(has_text='15.77').first
        expect(area).to_contain_text('15.77')
        area.hover()
        expect(page.locator('.map path[fill="#acd0ff"]')).to_have_count(1)
        page.locator('.areas summary').click()
        other = context.new_page()
        other.set_default_timeout(7000)
        other.goto(url)
        other.get_by_text('编辑布局', exact=True).click()
        other.get_by_role('button', name='家具', exact=True).click()
        other.get_by_title('拖放或点击添加沙发', exact=True).click()
        hit('分屏')
        lamp=next(o for o in initial['furniture'] if o['deviceId']=='lamp-01')
        click_point(lamp['x'], lamp['y'])
        page.locator('.bubble [title="复制"]').click()
        page.get_by_label('名称',exact=True).fill('备用灯')
        page.get_by_label('宽度 m').fill('0.6')
        page.get_by_label('进深 m').fill('0.5')
        shot('split')
        hit('平面图')
        for name in ['单开门','窗户']:
            hit('家具')
            page.get_by_title('拖放或点击添加'+name,exact=True).click()
            page.locator('.bubble [title="旋转 90°"]').click()
        hit('选择')
        click_point(1.5,0)
        page.locator('button.banner').click()
        page.get_by_label('长度 m').fill('9')
        hit('应用长度')
        assert read_plan() == initial
        hit('保存布局')
        page.get_by_text('编辑布局', exact=True).wait_for()
        saved = read_plan()
        assert saved['walls'][0]['end']==[9,0]
        assert saved['furniture'][0]['deviceId']=='lamp-01'
        copy,door,window = saved['furniture'][-3:]
        assert copy['deviceId'] and copy['deviceId']!='lamp-01'
        assert (copy['width'],copy['height'])==(.6,.5)
        assert [(o['typeId'],o['rotation']) for o in (door,window)]==[('door',90),('window',90)]
        other.get_by_text('保存布局',exact=True).click()
        expect(other.get_by_role('alert')).to_contain_text('其他页面')
        assert other.locator('.map g[data-id]').count()==43
        assert read_plan()==saved
        other.close()
        page.reload()
        hit('平面图')
        expect(page.locator('.map g[data-id]')).to_have_count(45)
        hit('物品清单')
        page.get_by_placeholder('搜索物品名称').fill('备用灯')
        hit('定位编辑')
        expect(page.get_by_label('宽度 m')).to_have_value('0.6')
        expect(page.get_by_label('进深 m')).to_have_value('0.5')

        window = window | {'x':5, 'y':4.25, 'width':1.8, 'height':.14}
        isolated = page.request.put(url+'/api/floor-plan', data={
            'baseVersion':saved['version'], 'walls':[], 'furniture':[window],
        })
        assert isolated.ok
        page.reload()
        hit('编辑布局')
        hit('选择')
        click_point(5,4.25)
        expect(page.get_by_role('heading', name='编辑属性')).to_be_visible()
        expect(page.get_by_label('名称', exact=True)).to_have_value('窗户')
        expect(page.get_by_label('宽度 m')).to_have_value('1.8')
        expect(page.get_by_label('角度 °')).to_have_value('90')
        hit('三维')
        hit('选择')
        expect(page.get_by_role('heading', name='编辑属性')).to_have_count(0)
        canvas = page.locator('.studio .viewer canvas')
        canvas.wait_for()
        shot('window')
        rect = canvas.bounding_box()
        assert rect
        # The window is centered over the camera target. Project its pane center along world up.
        zoom = min(rect['width']/(10+8.5*.65), rect['height']/(8.5*.7+10*.36+3.6))
        up_scale = hypot(6,12.75)/hypot(6,12.75,11.14)
        page.mouse.click(rect['x']+rect['width']/2, rect['y']+rect['height']/2-(1.52-.86)*zoom*up_scale)
        expect(page.get_by_label('名称', exact=True)).to_have_value('窗户')
        expect(page.get_by_label('宽度 m')).to_have_value('1.8')
        expect(page.get_by_label('角度 °')).to_have_value('90')
        assert not errors,errors
        print('PASS editor, catalog, dimensions, window selection in both views, conflict, reload, inventory')
        browser.close()


if __name__ == '__main__':
    check()
