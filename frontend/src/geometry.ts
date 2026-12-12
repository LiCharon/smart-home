import type {Point, Wall} from './model'

const eps=1e-7
const delta=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1]]
const cross=(a:Point,b:Point)=>a[0]*b[1]-a[1]*b[0]
const distance=(a:Point,b:Point)=>Math.hypot(...delta(a,b))
const at=(p:Point,d:Point,t:number):Point=>[p[0]+t*d[0],p[1]+t*d[1]]

export function snapWall(p:Point,walls:Wall[],radius:number,start?:Point):Point{
 let nearest:Point|undefined
 for(const wall of walls)for(const end of [wall.start,wall.end]){
  const d=distance(p,end)
  if(d<=radius){nearest=end;radius=d}
 }
 if(nearest)return nearest
 if(!start)return p
 const [dx,dy]=delta(p,start).map(Math.abs)
 if(dx<dy&&dx<radius)return [start[0],p[1]]
 if(dy<dx&&dy<radius)return [p[0],start[1]]
 return p
}

export function resizeWall(wall:Wall,length:number):Wall|undefined{
 const {start,end}=wall
 const current=distance(start,end)
 if(!Number.isFinite(length)||length<=0||current<eps)return
 const next=at(start,delta(end,start),length/current)
 if(next.some(v=>v<0||v>50))return
 return {start,end:next}
}

// 两条线交叉时同时拆分。共线重叠处用端点拆分，重复边交给邻接集合去重。
function split(a:Wall,b:Wall,first:Point[],second:Point[]){
 const u=delta(a.end,a.start),v=delta(b.end,b.start),w=delta(b.start,a.start)
 const det=cross(u,v)
 if(Math.abs(det)<eps){
  if(Math.abs(cross(w,u))>eps)return
  const within=(p:Point,s:Wall)=>distance(p,s.start)+distance(p,s.end)<=distance(s.start,s.end)+eps
  for(const p of [a.start,a.end])if(within(p,b))second.push(p)
  for(const p of [b.start,b.end])if(within(p,a))first.push(p)
  return
 }
 const t=cross(w,v)/det,k=cross(w,u)/det
 if(t< -eps||t>1+eps||k< -eps||k>1+eps)return
 const p=at(a.start,u,t)
 first.push(p);second.push(p)
}

// 判断一个独立墙圈属于哪块区域。相邻区域共享的边不属于内部。
function inside(points:Point[],p:Point){
 let odd=false
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length]
  if(distance(p,a)<eps)return false
  if((a[1]>p[1])!==(b[1]>p[1])&&
     p[0]<a[0]+(p[1]-a[1])*(b[0]-a[0])/(b[1]-a[1]))odd=!odd
 }
 return odd
}

export type Region={points:Point[],area:number,holes:Point[][]}
export function regions(walls:Wall[]):Region[]{
 const parts=walls.map(w=>[w.start,w.end])
 for(let i=0;i<walls.length;i++)for(let j=0;j<i;j++)split(walls[i],walls[j],parts[i],parts[j])
 const nodes:Point[]=[],index=new Map<string,number>(),links:Set<number>[]=[]
 function vertex(p:Point){
  const key=p.map(v=>Math.round(v/eps)).join(',')
  const id=index.get(key)
  if(id!==undefined)return id
  index.set(key,nodes.length)
  links.push(new Set())
  return nodes.push(p)-1
 }
 parts.forEach((list,i)=>{
  const start=walls[i].start
  const ids=list.sort((a,b)=>distance(start,a)-distance(start,b)).map(vertex)
  for(let j=1;j<ids.length;j++){
   const a=ids[j-1],b=ids[j]
   if(a!==b){links[a].add(b);links[b].add(a)}
  }
 })
 const around=links.map((adj,i)=>{
  const angle=(j:number)=>Math.atan2(nodes[j][1]-nodes[i][1],nodes[j][0]-nodes[i][0])
  return [...adj].sort((a,b)=>angle(a)-angle(b))
 })
 // 每条有向边沿同侧追踪一次，区分外围反向环和内部区域。
 const visited=nodes.map(()=>new Set<number>())
 const result:Region[]=[]
 const outer:Region[]=[]
 around.forEach((neighbors,i)=>{
  for(const j of neighbors){
   let a=i,b=j,sum=0
   const points:Point[]=[]
   while(!visited[a].has(b)){
    visited[a].add(b)
    points.push(nodes[a])
    sum+=cross(nodes[a],nodes[b])
    const choices=around[b]
    const next=choices[(choices.indexOf(a)+choices.length-1)%choices.length]
    a=b;b=next
   }
   if(Math.abs(sum)>eps){
    const target=sum>0?result:outer
    target.push({area:Math.abs(sum)/2,points,holes:[]})
   }
  }
 })
 // 内圈只从直接包围它的区域扣除一次，避免嵌套面积重复统计。
 for(const ring of outer){
  let parent:Region|undefined
  for(const face of result){
   if(face.area>ring.area&&(!parent||face.area<parent.area)&&inside(face.points,ring.points[0]))parent=face
  }
  parent?.holes.push(ring.points)
 }
 for(const face of result)for(const hole of face.holes){
  face.area+=hole.reduce((s,p,i)=>s+cross(p,hole[(i+1)%hole.length]),0)/2
 }
 return result
}
