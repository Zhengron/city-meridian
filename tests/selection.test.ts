import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { SelectionMask } from '../src/selection-mask.ts'
import { CityView } from '../src/view.ts'

test('选择遮罩保留面索引、复原原索引并支持空批次',()=>{
 const mask=new SelectionMask()
 mask.restore();mask.hide([], 'a')
 for(const indexed of [false,true]) {
  const source=new THREE.BoxGeometry()
  const geo=indexed?source:source.toNonIndexed()
  const original=geo.getIndex()
  const mesh=new THREE.Mesh(geo)
  mesh.userData.pickRanges=[{end:2,id:'a',floor:1},{end:12,id:'b',floor:2}]
  const originalFirst=original?.getX(6)??6
  mask.hide([new THREE.Group(),new THREE.Mesh(new THREE.BoxGeometry()),mesh],'a')
  assert.equal(geo.index!.getX(0),geo.index!.getX(1))
  assert.equal(geo.index!.getX(6),originalFirst)
  mask.hide([mesh],'b')
  assert.notEqual(geo.index!.getX(0),geo.index!.getX(1))
  assert.equal(geo.index!.getX(6),geo.index!.getX(7))
  mask.restore();assert.equal(geo.getIndex(),original)
  mask.hide([mesh],'missing');assert.equal(geo.getIndex(),original)
 }
})
test('选楼剖切只重建该楼，保留城市批次与取消选择',()=>{
 const view=Object.create(CityView.prototype) as any
 view.root=new THREE.Group();view.shared=new Map();view.selectionCompatible=true
 view.renderer={shadowMap:{needsUpdate:false}}
 const city={objects:[{id:'a',catalogId:'office-a',name:'东座',x:0,z:0,length:40,width:32,height:40,rot:0},{id:'b',catalogId:'office-a',name:'西座',x:100,z:0,length:40,width:32,height:40,rot:0}]}
 view.skinMat=()=>new THREE.MeshStandardMaterial()
 for(const p of city.objects) view.addPlace(p,false,null)
 view.batchStatic()
 const batches=[...view.root.children]
 const geometries=batches.filter((m:any)=>m.geometry).map((m:any)=>m.geometry)
 let created=0
 const original=view.addPlace.bind(view)
 view.addPlace=(...args:any[])=>{created++;return original(...args)}
 for(const [id,floor] of [['a',2],['a',5],['b',null]] as const) {
  assert.equal(view.updateSelection(city,id,floor),true)
  assert.ok(batches.every(b=>view.root.children.includes(b)))
  assert.ok(geometries.every(g=>batches.some((m:any)=>m.geometry===g)))
 }
 assert.equal(created,3)
 assert.equal(view.updateSelection(city,null,null),true)
 assert.equal(view.root.children.length,batches.length)
 for(const g of geometries) assert.equal(g.getIndex(),null)
 assert.equal(view.updateSelection(city,'road',null),false)
 view.selectionCompatible=false
 assert.equal(view.updateSelection(city,'a',null),false)
})
