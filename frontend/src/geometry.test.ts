import {expect,test} from 'vitest'
import {regions,snapWall,resizeWall} from './geometry'
import type {Point,Wall} from './model'

const segment=(start:Point,end:Point):Wall=>({start,end})
const points:Point[]=[[1,1],[7,1],[7,5],[1,5]]
const box=points.map((p,i)=>segment(p,points[(i+1)%4]))
const areas=(walls:Wall[])=>regions(walls).map(r=>r.area).sort((a,b)=>a-b)

test('空白、缺口和孤立线不计入面积',()=>{
 expect(areas([])).toEqual([])
 expect(areas(box.slice(1))).toEqual([])
 expect(areas([...box,segment([3,1],[3,2])])).toEqual([24])
})
test('重复边、分隔墙和十字交点',()=>{
 expect(areas([...box,box[0],segment([3,1],[3,5])])).toEqual([8,16])
 expect(areas([...box,segment([3,1],[3,5]),segment([1,3],[7,3])])).toEqual([4,4,8,8])
})
test('斜墙、反向绘制和凹形',()=>{
 expect(areas([...box,segment([1,1],[7,5])])).toEqual([12,12])
 expect(areas(box.map(({start,end})=>({start:end,end:start})))).toEqual([24])
 expect(areas([...box,segment([2,1],[2,3]),segment([2,3],[1,3])])).toEqual([2,22])
})
test('端点优先吸附，辅助水平，调整长度保持起点和方向',()=>{
 expect(snapWall([.9,1.1],box,.16)).toEqual([1,1])
 expect(snapWall([4,1.1],box,.15,[1,1])).toEqual([4,1])
 expect(resizeWall(box[0],3)?.end).toEqual([4,1])
 expect(resizeWall(box[0],51)).toBeUndefined()
 expect(resizeWall(box[0],0)).toBeUndefined()
})

test('独立内圈从外圈面积中扣除，不重复统计',()=>{
 const inner:Point[]=[[2,2],[4,2],[4,3],[2,3]]
 const walls=inner.map((p,i)=>segment(p,inner[(i+1)%4]))
 expect(areas([...box,...walls])).toEqual([2,22])
})

test('多层嵌套仅扣除直接内圈，相邻区域面积独立',()=>{
 const ring=(x:number,y:number,w:number,h:number)=>{
  const v:Point[]=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
  return v.map((p,i)=>segment(p,v[(i+1)%4]))
 }
 expect(areas([...box,...ring(2,2,4,2),...ring(3,2.5,1,1)])).toEqual([1,7,16])
 expect(areas([...box,...ring(7,1,1,4)])).toEqual([4,24])
})
