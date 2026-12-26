import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { grassPixels } from '../src/landscape.ts'
import { TrafficBatch } from '../src/traffic-batch.ts'
import { CityView } from '../src/view.ts'

test('草坪纹理稳定、尺寸边界及自然色差',()=>{
  for(const size of [2,128,512]) {
    const pixels=grassPixels(size)
    assert.equal(pixels.length,size*size*4)
    assert.deepEqual(pixels,grassPixels(size))
    assert.ok(new Set(pixels).size>Math.min(20,size*size))
    for(let i=0;i<pixels.length;i+=4) {
      assert.equal(pixels[i+3],255)
      assert.ok(pixels[i+1]>pixels[i])
    }
  }
  for(const size of [0,1,-1,NaN,Infinity,1.5,513]) assert.throws(()=>grassPixels(size),RangeError)
})
test('车辆保持数量、颜色及变换，空交通与错误输入安全',()=>{
  const mat=new THREE.MeshStandardMaterial()
  for(const count of [0,1,72]) {
    const batch=new TrafficBatch(count,mat,mat)
    const poses=Array.from({length:count},(_,i)=>{
      const p=new THREE.Object3D();p.position.set(i*3,2,i*4);p.rotation.y=i*.2;return p
    })
    batch.update(poses)
    assert.equal(batch.body.count,count)
    assert.equal(batch.cabin.count,count)
    const actual=new THREE.Matrix4()
    poses.forEach((p,i)=>{
      batch.body.getMatrixAt(i,actual)
      const expected=p.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0,.38,0))
      actual.elements.forEach((v,j)=>assert.ok(Math.abs(v-expected.elements[j])<.0001))
    })
    assert.throws(()=>batch.update([...poses,new THREE.Object3D()]),RangeError)
    batch.body.geometry.dispose();batch.cabin.geometry.dispose();batch.body.dispose();batch.cabin.dispose()
  }
})
test('草地材质缓存、树种分叉及公园绘制不丢失拾取',()=>{
 const view=Object.create(CityView.prototype) as any
 view.shared=new Map();view.root=new THREE.Group()
 const grass=view.grassMat()
 assert.equal(view.grassMat(),grass)
 assert.equal(grass.map.image.data.length,128*128*4)
 for(const kind of [0,1,2,3,4,-1]) {
  const group=new THREE.Group()
  view.plantTree(group,5,8,2,kind)
  const tree=group.children[0]
  assert.equal(tree.position.x,5)
  assert.ok(tree.children.length>=5)
  assert.ok(new THREE.Box3().setFromObject(tree).max.y>5)
 }
 view.addPlace({id:'park-test',catalogId:'park-major',name:'公园',x:0,z:0,length:30,width:40,height:14,rot:0},false,null)
 assert.ok(view.root.children.length>0)
 view.batchStatic()
 assert.ok(view.root.children.some((m:any)=>m.userData.pickRanges?.some((r:any)=>r.id==='park-test')))
 view.clear(view.root)
 assert.equal(view.root.children.length,0)
})
test('独立窗灯遮罩、全部天气切换与白天复位',()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'document')
 const fills:any[]=[]
 const ctx={save(){},restore(){},translate(){},scale(){},fillStyle:'',fillRect(...args:any[]){fills.push([this.fillStyle,...args])},createLinearGradient(){return {addColorStop(){}}}}
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(){return {width:0,height:0,getContext(){return ctx}}}}})
 try {
  const view=Object.create(CityView.prototype) as any
  view.shared=new Map();view.scene=new THREE.Scene();view.sky=new THREE.Mesh(new THREE.SphereGeometry(),new THREE.MeshBasicMaterial())
  view.sun=new THREE.DirectionalLight();view.hemi=new THREE.HemisphereLight();view.rain={visible:false};view.fogNear=1600;view.fogFar=5000
  for(const kind of ['glass','glass-bronze','glass-green','masonry']) {
    const mat=view.facadeMat(kind)
    assert.notEqual(mat.map,mat.emissiveMap)
    assert.equal(view.facadeMat(kind),mat)
  }
  for(const key of ['curb-stone','park-gravel','lamp-head','asphalt']) view.shared.set(key,new THREE.MeshStandardMaterial())
  for(const weather of ['night','rain','fog','overcast','cloudy','sunny','sunny']) {
    view.weather=weather;view.applyWeather()
    assert.equal(view.rain.visible,weather==='rain')
    assert.equal(view.shared.get('lamp-head').emissiveIntensity,weather==='night'?2:0)
    assert.equal(view.shared.get('facade-glass').emissiveIntensity,weather==='night'?1.2:.08)
  }
  assert.ok(fills.some(v=>v[0]==='#000000'))
 } finally {
  if(original) Object.defineProperty(globalThis,'document',original)
  else Reflect.deleteProperty(globalThis,'document')
 }
})



test('交通集成保持两批次、更新与重建释放',()=>{
 const view=Object.create(CityView.prototype) as any
 view.shared=new Map();view.root=new THREE.Group()
 const map={roads:[{catalogId:'local',height:0,width:18,points:[{x:0,z:0},{x:100,z:0}]},{catalogId:'bridge',height:10,width:20,points:[{x:0,z:100},{x:100,z:100}]}]}
 view.addTraffic(map,{kpis:{jobMatched:1800,shipped:0,sea:0}})
 assert.equal(view.vehicles.length,72)
 assert.equal(view.root.children.length,2)
 view.trafficBatch.update(view.vehicles.map((v:any)=>v.mesh))
 let disposed=0
 for(const mesh of view.root.children) mesh.addEventListener('dispose',()=>disposed++)
 view.clear(view.root)
 assert.equal(disposed,2)
 view.addTraffic({roads:[]},{kpis:{jobMatched:0,shipped:0,sea:80}})
 assert.equal(view.vehicles.length,0)
 assert.equal(view.root.children.length,3)
 view.clear(view.root)
})


test('帧更新驱动车辆、近景恢复细节且隐藏批次不参与拾取',()=>{
 const view=Object.create(CityView.prototype) as any
 view.root=new THREE.Group();view.shared=new Map()
 view.addTraffic({roads:[{catalogId:'local',width:18,height:0,points:[{x:0,z:0},{x:100,z:0}]}]},{kpis:{jobMatched:36,shipped:0,sea:0}})
 view.clock={getDelta:()=>.016};view.waterMat={uniforms:{uTime:{value:0}}}
 view.applyWeather=()=>{};view.sun=new THREE.DirectionalLight();view.sky=new THREE.Object3D()
 view.controls={target:new THREE.Vector3(),update(){}};view.camera=new THREE.PerspectiveCamera();view.camera.position.set(0,700,0)
 view.renderer={shadowMap:{needsUpdate:false},render(){}};view.scene=new THREE.Scene();view.rain={visible:false}
 view.shadowAt=0;view.shadowTarget=new THREE.Vector3(Infinity,Infinity,Infinity);view.clampAboveGround=()=>{};view.projection='persp'
 const detail=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial())
 detail.userData.detailBounds=new THREE.Box3(new THREE.Vector3(-5,0,-5),new THREE.Vector3(5,10,5))
 view.root.add(detail)
 view.tick({clockMin:900});assert.equal(detail.visible,false)
 view.camera.position.set(0,100,0);view.tick({clockMin:900});assert.equal(detail.visible,true)
 assert.ok(view.vehicles[0].t>0)
 detail.visible=false
 view.ray=()=>({intersectObjects(objects:any[]){assert.ok(!objects.includes(detail));return []}})
 assert.equal(view.pick(10,10),null)
 view.ray=()=>null;assert.equal(view.pick(10,10),null)
 view.ray=()=>({intersectObjects(){return [{object:{userData:{pickRanges:[{end:2,id:'tower',floor:3}]}},faceIndex:1}]}})
 assert.deepEqual(view.pick(10,10),{id:'tower',floor:3})
 view.clear(view.root)
})

import { CATALOG } from '../src/catalog.ts'
test('草地接入不改变广场及建筑类型的材质和楼层分支',()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'document')
 const ctx={save(){},restore(){},translate(){},scale(){},fillStyle:'',fillRect(){},createLinearGradient(){return {addColorStop(){}}}}
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(){return {width:0,height:0,getContext(){return ctx}}}}})
 try {
  const view=Object.create(CityView.prototype) as any
  view.shared=new Map();view.root=new THREE.Group()
  for(const item of CATALOG.filter(i=>!['road','zone','terrain'].includes(i.group))) {
   for(const floor of [null,1]) {
    view.addPlace({id:item.id,catalogId:item.id,name:item.name,x:0,z:0,...item.anchor,rot:0},true,floor)
   }
  }
  assert.ok(view.root.children.length>20)
  view.batchStatic()
  assert.ok(view.root.children.some((m:any)=>m.userData.detailBounds))
  view.clear(view.root)
 } finally {if(original) Object.defineProperty(globalThis,'document',original);else Reflect.deleteProperty(globalThis,'document')}
})

test('tree templates stay bounded, deterministic, and survive batch disposal',()=>{
 const view=Object.create(CityView.prototype) as any
 view.shared=new Map();view.root=new THREE.Group()
 for(let kind=0;kind<5;kind++) for(let i=0;i<80;i++) view.plantTree(view.root,i,i*2,1+(i%3),kind)
 assert.ok(view.treeTemplates.size<=40)
 const group=new THREE.Group()
 view.plantTree(group,5,8,2,0);view.plantTree(group,5,8,2,0)
 const a=group.children[0] as THREE.Group,b=group.children[1] as THREE.Group
 assert.deepEqual(a.scale.toArray(),b.scale.toArray())
 assert.equal((a.children[0] as THREE.Mesh).geometry,(b.children[0] as THREE.Mesh).geometry)
 assert.notEqual(a.children[0],b.children[0])
 const geometry=(a.children[0] as THREE.Mesh).geometry
 let disposed=0;geometry.addEventListener('dispose',()=>disposed++)
 view.root.add(group);view.batchStatic();view.clear(view.root)
 assert.equal(disposed,0)
 view.plantTree(view.root,5,8,2,0);view.batchStatic()
 assert.ok(view.root.children.some((m:any)=>m.geometry?.getAttribute('position').count>0))
 view.clear(view.root)
})
