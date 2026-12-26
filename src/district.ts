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
  ctx.fillStyle='#6d8054'
  ctx.fillRect(left,top,width,depth)
  const random=plantRandom('meadow-grain')
  for(let i=0;i<4500;i++){
    ctx.fillStyle=i%2?'#3f593926':'#9fb06d22'
    ctx.beginPath()
    ctx.ellipse(left+random()*width,top+random()*depth,2+random()*16,2+random()*9,random()*3,0,Math.PI*2)
    ctx.fill()
  }
  ctx.lineCap='round'
  for(const road of roads){
    ctx.beginPath()
    for(const p of road.points) ctx.lineTo(p.x,p.z)
    ctx.strokeStyle='#b4b1a6'
    ctx.lineWidth=road.width+11.5
    ctx.stroke()
    ctx.strokeStyle='#cfc9bc'
    ctx.lineWidth=road.width+9.2
    ctx.stroke()
  }
  for(const p of lots){
    ctx.save()
    ctx.translate(p.x,p.z)
    ctx.rotate(p.angle)
    const w=p.length,d=p.width
    ctx.fillStyle='#b8b6ab'
    ctx.beginPath()
    ctx.roundRect(-w/2-5.5,-d/2-5.5,w+11,d+11,3.5)
    ctx.fill()
    ctx.strokeStyle='#d6d0c2'
    ctx.lineWidth=.9
    ctx.stroke()
    // Subtle plaza paving joints around building perimeter
    ctx.strokeStyle='rgba(92,90,84,0.16)'
    ctx.lineWidth=.35
    for(let gx=-w/2-4;gx<=w/2+4;gx+=6) {
      ctx.beginPath();ctx.lineTo(gx,-d/2-5);ctx.lineTo(gx,d/2+5);ctx.stroke()
    }
    ctx.shadowColor='#111e26cc'
    ctx.shadowBlur=11
    ctx.shadowOffsetX=-4
    ctx.shadowOffsetY=4
    ctx.fillStyle='#5f6a66'
    ctx.fillRect(-w/2,-d/2,w,d)
    ctx.restore()
  }
  for(const p of trees){
    const shade=ctx.createRadialGradient(p.x,p.z,0,p.x,p.z,5.5*p.scale)
    shade.addColorStop(0,'#172e1dc0')
    shade.addColorStop(1,'#243d2400')
    ctx.fillStyle=shade
    ctx.fillRect(p.x-14,p.z-14,28,28)
  }
}
