import { plantRandom } from './planting'
import type { City, Pt } from './types'

export function districtPlan(city: City) {
  const roads = city.roads.filter(r => !['bridge','elevated','sea-approach','ramp'].includes(r.catalogId))
  const points = roads.flatMap(r => r.points)
  if (!points.length || points.length > 2000) return null
  const xs = points.map(p => p.x), zs = points.map(p => p.z)
  const left = Math.min(...xs), top = Math.min(...zs)
  const width = Math.max(...xs)-left, depth = Math.max(...zs)-top
  if (Math.min(width,depth)<80 || Math.max(width,depth)>2200 || city.rivers.length) return null
  const lots = city.objects.map(p => {
    const angle = p.rot*Math.PI/180
    return { ...p, angle, cos:Math.cos(angle), sin:Math.sin(angle) }
  })
  const segments = roads.flatMap(r => r.points.slice(1).map((b,i) => {
    const a = r.points[i], dx=b.x-a.x, dz=b.z-a.z
    return {a,dx,dz,len:dx*dx+dz*dz || 1, radius:r.width/2+4}
  }))
  const random=plantRandom('meridian-courtyards')
  const trees: (Pt & {scale:number;kind:number})[]=[]
  for(let i=0;i<1400 && trees.length<180;i++) {
    const x=left+random()*width, z=top+random()*depth
    if(lots.some(p=>{
      const dx=x-p.x,dz=z-p.z
      return Math.abs(dx*p.cos+dz*p.sin)<p.length/2+8 && Math.abs(dz*p.cos-dx*p.sin)<p.width/2+8
    })) continue
    if(segments.some(s=>{
      const dx=x-s.a.x,dz=z-s.a.z
      const t=Math.max(0,Math.min(1,(dx*s.dx+dz*s.dz)/s.len))
      return (dx-t*s.dx)**2+(dz-t*s.dz)**2 < (s.radius+4)**2
    })) continue
    if(trees.some(p=>(x-p.x)**2+(z-p.z)**2<64)) continue
    trees.push({x,z,scale:1.35+random()*.75,kind:random()<.2?2:3})
  }
  return {left,top,width,depth,roads,lots,trees}
}

export function paintDistrict(ctx:CanvasRenderingContext2D,plan:NonNullable<ReturnType<typeof districtPlan>>) {
  const {left,top,width,depth,roads,lots,trees}=plan
  ctx.scale(ctx.canvas.width/width,ctx.canvas.height/depth)
  ctx.translate(-left,-top)
  ctx.fillStyle='#829961'
  ctx.fillRect(left,top,width,depth)
  const random=plantRandom('meadow-grain')
  for(let i=0;i<4500;i++){
    ctx.fillStyle=i%2?'#496f4422':'#bace7920'
    ctx.beginPath()
    ctx.ellipse(left+random()*width,top+random()*depth,2+random()*16,2+random()*9,random()*3,0,Math.PI*2)
    ctx.fill()
  }
  ctx.lineCap='round'
  for(const road of roads){
    ctx.beginPath()
    for(const p of road.points) ctx.lineTo(p.x,p.z)
    ctx.strokeStyle='#bebcb0'
    ctx.lineWidth=road.width+11
    ctx.stroke()
  }
  for(const p of lots){
    ctx.save()
    ctx.translate(p.x,p.z)
    ctx.rotate(p.angle)
    const w=p.length,d=p.width
    ctx.fillStyle='#bcbdb2'
    ctx.beginPath()
    ctx.roundRect(-w/2-4,-d/2-4,w+8,d+8,3)
    ctx.fill()
    ctx.strokeStyle='#ded9c8'
    ctx.lineWidth=.8
    ctx.stroke()
    ctx.shadowColor='#182d34ad'
    ctx.shadowBlur=8
    ctx.shadowOffsetX=-3
    ctx.shadowOffsetY=3
    ctx.fillStyle='#727e78'
    ctx.fillRect(-w/2,-d/2,w,d)
    ctx.restore()
  }
  for(const p of trees){
    const shade=ctx.createRadialGradient(p.x,p.z,0,p.x,p.z,5*p.scale)
    shade.addColorStop(0,'#203d26ad')
    shade.addColorStop(1,'#32533100')
    ctx.fillStyle=shade
    ctx.fillRect(p.x-12,p.z-12,24,24)
  }
}
