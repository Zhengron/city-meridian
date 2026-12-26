import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {createCbd} from '../src/cbd.ts'
import {districtPlan} from '../src/district.ts'
import {CityView} from '../src/view.ts'

test('courtyard trees remain stable and clear buildings and streets',()=>{
  const city=createCbd(), plan=districtPlan(city)!
  assert.ok(plan.trees.length>80 && plan.trees.length<=180)
  assert.deepEqual(plan.trees,districtPlan(city)!.trees)
  for(const t of plan.trees) {
    for(const p of plan.lots) assert.ok(Math.abs(p.x-t.x)>=p.length/2+7.99 || Math.abs(p.z-t.z)>=p.width/2+7.99)
    for(const r of plan.roads) {
      const [a,b]=r.points
      const dx=Math.max(0,Math.min(a.x,b.x)-t.x,t.x-Math.max(a.x,b.x))
      const dz=Math.max(0,Math.min(a.z,b.z)-t.z,t.z-Math.max(a.z,b.z))
      assert.ok(Math.hypot(dx,dz)>=r.width/2+8)
    }
  }
  assert.equal(districtPlan({...city,roads:[]}),null)
  assert.equal(districtPlan({...city,rivers:[city.roads[0]]}),null)
  assert.equal(districtPlan({...city,roads:[city.roads[0]]}),null)
  assert.equal(districtPlan({...city,roads:Array(1100).fill(city.roads[0])}),null)
  const extra={...city.roads[0],points:[{x:0,z:0},{x:5000,z:5000}]}
  assert.equal(districtPlan({...city,roads:[extra]}),null)
  extra.points=[city.roads[0].points[0],city.roads[0].points[0]]
  assert.ok(districtPlan({...city,roads:[...city.roads,extra]}))
})
test('district surface draws seeded planting shadows and releases its map on replacement',()=>{
  const city=createCbd(),view=Object.create(CityView.prototype) as any
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document')
  const canvas:any={}
  let pads=0,shadows=0
  const noop=()=>{}
  canvas.getContext=()=>({canvas,scale:noop,translate:noop,fillRect:noop,beginPath:noop,ellipse:noop,fill:noop,lineTo:noop,stroke:noop,save:noop,rotate:noop,restore:noop,roundRect(){pads++},createRadialGradient(){shadows++;return {addColorStop:noop}}})
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>canvas}})
  try {
    view.root=new THREE.Group();view.shared=new Map()
    view.addUrbanFloor(city)
    assert.equal(pads,city.objects.length)
    assert.equal(shadows,districtPlan(city)!.trees.length)
    let released=0
    view.districtMaterial.map.addEventListener('dispose',()=>released++)
    view.districtMaterial.addEventListener('dispose',()=>released++)
    view.clear(view.root);view.addUrbanFloor({...city,roads:[]})
    assert.equal(released,2);assert.equal(view.root.children.length,0)
  } finally {if(previous) Object.defineProperty(globalThis,'document',previous);else Reflect.deleteProperty(globalThis,'document')}
})

