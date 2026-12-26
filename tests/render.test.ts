import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { CityView } from '../src/view.ts'

test('静态合批保留楼层、材质分组和实例变换', () => {
  const root = new THREE.Group()
  const material = new THREE.MeshStandardMaterial()
  const cap = new THREE.MeshStandardMaterial()
  const building = new THREE.Group()
  building.position.x = 20
  building.userData.pick = 'building'
  const a = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 4), [material,material,cap,cap,material,material])
  a.userData.floor = 2
  a.userData.pick = 'building'
  building.add(a)
  const b = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1), material, 2)
  b.setMatrixAt(0, new THREE.Matrix4().makeTranslation(3,0,0))
  b.setMatrixAt(1, new THREE.Matrix4().makeTranslation(6,0,0))
  building.add(b)
  root.add(building)
  const view = Object.create(CityView.prototype) as any
  view.root = root
  view.shared = new Map()
  view.batchStatic()
  const meshes = root.children.filter((v) => v instanceof THREE.Mesh) as THREE.Mesh[]
  assert.ok(meshes.length >= 2)
  assert.equal(building.children.length, 0)
  assert.equal(building.parent,null)
  assert.equal(meshes.reduce((n,m) => n + m.geometry.getAttribute('position').count / 3,0), 36)
  assert.ok(meshes.flatMap((m) => m.userData.pickRanges).some((r) => r.id === 'building' && r.floor === 2))
  const merged = meshes.filter((m) => m.material === material)
  merged.forEach(m => m.geometry.computeBoundingBox())
  assert.equal(Math.max(...merged.map(m => m.geometry.boundingBox!.max.x)), 26.5)
  root.clear()
  view.batchStatic()
  assert.equal(root.children.length,0)
})

import { buildingFloors } from '../src/floors.ts'
test('写字楼顶层保持连续幕墙且不再生成屋顶机房盖子', () => {
  for (const height of [24, 48, 168, 400]) {
    const floors = buildingFloors('office-a',44,34,height)
    const top = floors.at(-1)!
    assert.equal(top.skin, 'glass')
    if (top.use === '设备层') {
      assert.equal(top.length, floors.at(-2)!.length)
      assert.equal(top.width, floors.at(-2)!.width)
      assert.equal(top.jobs, 0)
    }
    const view = Object.create(CityView.prototype) as any
    view.root = new THREE.Group()
    view.shared = new Map()
    view.skinMat = () => new THREE.MeshStandardMaterial()
    let roofCalls = 0
    view.addRoof = () => roofCalls++
    view.addPlace({id:'test-office', catalogId:'office-a', name:'测试办公楼', x:0,z:0,rot:0,length:44,width:34,height},false,null)
    assert.equal(roofCalls,0)
    const bounds = new THREE.Box3().setFromObject(view.root)
    assert.ok(bounds.max.y <= height + .01)
  }
})

import { platesFor } from '../src/view.ts'
test('所有办公体型顶层不得反弹为工字帽',()=>{
  for(const form of ['slab','point','step','twin','round','angle'] as const) {
    const previous=platesFor(form,{index:41,length:33.44,width:25.84,use:'标准层'})
    const top=platesFor(form,{index:42,length:33.44,width:25.84,use:'设备层'})
    assert.equal(top.length,previous.length)
    top.forEach((plate,i)=>{
      assert.ok(plate.length<=previous[i].length+.001)
      assert.ok(plate.width<=previous[i].width+.001)
    })
  }
})

import { findPickRange } from '../src/picking.ts'
test('合批拾取二分定位区间边界及无效输入',()=>{
 const r=[{end:2,id:'a',floor:1},{end:5,id:'b',floor:null},{end:10000,id:'c',floor:3}]
 for(const [n,id] of [[0,'a'],[1,'a'],[2,'b'],[4,'b'],[5,'c'],[9999,'c']] as const) assert.equal(findPickRange(r,n)?.id,id)
 for(const n of [-1,10000,NaN,1.5,Infinity]) assert.equal(findPickRange(r,n),undefined)
 assert.equal(findPickRange([],0),undefined)
})

import { detailVisible } from '../src/render-lod.ts'
test('立面细节远景隐藏、近景和边界保留',()=>{
 const box=new THREE.Box3(new THREE.Vector3(-5,0,-5),new THREE.Vector3(5,10,5))
 assert.equal(detailVisible(box,new THREE.Vector3(0,5,0)),true)
 assert.equal(detailVisible(box,new THREE.Vector3(355,5,0)),true)
 assert.equal(detailVisible(box,new THREE.Vector3(356,5,0)),false)
})
