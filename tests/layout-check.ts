import { createCbd } from '../src/cbd.ts'
import { simulate } from '../src/sim.ts'
const c=createCbd(); const collisions=[]
for(let i=0;i<c.objects.length;i++) for(let j=i+1;j<c.objects.length;j++) {
const a=c.objects[i],b=c.objects[j]
if(Math.abs(a.x-b.x)<(a.length+b.length)/2-.01 && Math.abs(a.z-b.z)<(a.width+b.width)/2-.01) collisions.push([a.name,b.name])
}
console.log(JSON.stringify({collisions,kpis:simulate(c).kpis,alerts:Object.values(simulate(c).buildings).filter(b=>b.alerts.length).map(b=>({name:c.objects.find(p=>p.id===b.id)?.name,alerts:b.alerts}))},null,2))
