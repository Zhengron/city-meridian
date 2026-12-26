/** Stable randomness: editing or selecting a building never reshuffles its park. */
export function plantRandom(seed: string): () => number {
  let state = 2166136261
  for (const ch of seed) state = Math.imul(state ^ ch.charCodeAt(0), 16777619)
  return () => {
    state += 0x6d2b79f5
    let t = Math.imul(state ^ state >>> 15, 1 | state)
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t)
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}
export function parkPlants(length: number, width: number, seed: string) {
  const out: { x: number; z: number; scale: number; kind: number; shrub: boolean; radius: number }[] = []
  if (!Number.isFinite(length) || !Number.isFinite(width) || length < 10 || width < 10) return out
  const paths = parkPaths(length,width)
  const random = plantRandom(seed)
  const clusters = Array.from({length: 7}, () => ({ x: (random()-.5)*length*.8, z: (random()-.5)*width*.8 }))
  const count = Math.min(720, Math.round(length*width/130))
  for (let attempt=0; attempt<count*24 && out.length<count; attempt++) {
    const shrub = random()<.22
    const scale = shrub ? .65 + random()*.85 : 1.3 + random()*1.5
    const radius = shrub ? scale*1.3 : scale*2.4
    const cluster = clusters[Math.floor(random()*clusters.length)]
    const x = random()<.78 ? cluster.x + (random()+random()-1)*length*.2 : (random()-.5)*length
    const z = random()<.78 ? cluster.z + (random()+random()-1)*width*.2 : (random()-.5)*width
    if (Math.abs(x)+radius>length/2 || Math.abs(z)+radius>width/2) continue
    if (pathClearance(x,z,paths)<radius) continue
    if (((x-length*.18)/(length*.16))**2+((z-width*.12)/(width*.13))**2<1) continue
    if (Math.abs(Math.abs(x)-length*.28)<radius+1.6 && Math.abs(Math.abs(z)-width*.28)<radius+.7) continue
    if (out.some(p=>Math.hypot(x-p.x,z-p.z)<(radius+p.radius)*.8)) continue
    // Broadleaf-dominant groves, conifers and occasional golden foliage; no alternating species rows.
    const kind = random()<.68 ? (random()<.5 ? 0 : 3) : random()<.65 ? 1 : 2
    out.push({x,z,scale,kind,shrub,radius})
  }
  return out
}

export function parkPaths(length:number,width:number) {
  const loop=Array.from({length:81},(_,i)=>{const a=i/80*Math.PI*2;const r=1+.07*Math.sin(a*3);return {x:Math.cos(a)*length*.39*r,z:Math.sin(a)*width*.36*r}})
  const paths=[{width:3.4,points:loop}]
  for(const offset of [-.24,0,.24]) paths.push({width:2.4,points:Array.from({length:61},(_,i)=>{const t=i/60;return {x:(t-.5)*length,z:(offset+.075*Math.sin(t*Math.PI*3))*width}})})
  paths.push({width:2.4,points:Array.from({length:41},(_,i)=>{const t=i/40;return {x:Math.sin(t*Math.PI*2)*length*.12,z:(t-.5)*width}})})
  return paths
}
export function pathClearance(x:number,z:number,paths:ReturnType<typeof parkPaths>) {
  let best=Infinity
  for(const path of paths) for(let i=1;i<path.points.length;i++) {
    const a=path.points[i-1],b=path.points[i],dx=b.x-a.x,dz=b.z-a.z
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz || 1)))
    best=Math.min(best,Math.hypot(x-a.x-t*dx,z-a.z-t*dz)-path.width/2)
  }
  return best
}
