import {expect,test} from 'vitest'
import {snapPoint,summary} from './model'
test('坐标吸附和边界',()=>expect(snapPoint(-1,2.48)).toEqual([0,2.5]))
test('待同步优先于上次确认值',()=>expect(summary({online:true,sync:1,type:"lamp",state:{power:true}})).toBe('待同步'))
test('空调显示设定值',()=>expect(summary({online:true,sync:0,type:'ac',state:{power:true,temperature:25}})).toBe('25°C'))
test('除湿时显示当前模式',()=>expect(summary({online:true,sync:0,type:'ac',state:{power:true,temperature:25,mode:'除湿'}})).toBe('除湿'))
