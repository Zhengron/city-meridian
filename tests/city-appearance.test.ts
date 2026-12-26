import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { facadeRooms,paintFacadeAtlas,mapFacadeUvs,bakeCanopyTint } from '../src/city-appearance.ts'
import { CityView } from '../src/view.ts'

test('room atlases are deterministic, varied and aligned across day/night',()=>{
 for(const kind of ['glass','glass-bronze','glass-green','masonry'] as const) {
  const rooms=facadeRooms(kind)
  assert.deepEqual(rooms,facadeRooms(kind));assert.equal(rooms.length,16)
  assert.equal(new Set(rooms.map(r=>`${r.x}:${r.y}`)).size,16)
  const windows=rooms.flatMap(r=>r.windows)
  assert.ok(windows.some(w=>w.lit)&&windows.some(w=>!w.lit))
  assert.ok(new Set(rooms.map(r=>r.shade)).size>8)
  for(const lights of [false,true]) {
   let saves=0,restores=0,bays=0
   const fills:any[]=[]
   const ctx={fillStyle:'',save(){saves++},restore(){restores++},translate(){},scale(){},fillRect(...args:number[]){fills.push([this.fillStyle,...args])}}
   paintFacadeAtlas(ctx as any,kind,lights,()=>bays++)
   assert.equal(saves,16);assert.equal(restores,16);assert.equal(bays,lights?0:16)
   assert.ok(fills.length>=16)
   if(lights) assert.equal(fills.filter(f=>f[0]!=='#000000').length,windows.filter(w=>w.lit).length)
  }
 }
})
test('facade UVs preserve window scale, roof UVs and floor alignment for box and cylinder',()=>{
 for(const round of [false,true]) {
  const geo=round?new THREE.CylinderGeometry(10,10,4,24):new THREE.BoxGeometry(20,4,12)
  const initial=geo.getAttribute('uv').clone()
  mapFacadeUvs(geo,20,4,12,2,'office',round)
  const uv=geo.getAttribute('uv'),normal=geo.getAttribute('normal')
  let sides=0
  for(let i=0;i<uv.count;i++) {
   assert.ok(Number.isFinite(uv.getX(i))&&Number.isFinite(uv.getY(i)))
   if(Math.abs(normal.getY(i))>.5) assert.equal(uv.getX(i),initial.getX(i))
   else sides++
  }
  assert.ok(sides>0)
  const next=round?new THREE.CylinderGeometry(10,10,4,24):new THREE.BoxGeometry(20,4,12)
  mapFacadeUvs(next,20,4,12,6,'office',round)
  for(let i=0;i<uv.count;i++) if(Math.abs(normal.getY(i))<.5) assert.ok(Math.abs(next.getAttribute('uv').getY(i)-uv.getY(i)-.25)<1e-6)
 }
})
test('canopy tint survives static batching without changing geometry or picking',()=>{
 const geometry=new THREE.SphereGeometry(2,8,6),count=geometry.getAttribute('position').count
 bakeCanopyTint(geometry)
 const color=geometry.getAttribute('color');assert.equal(color.count,count)
 assert.ok(Math.min(...color.array)<.7&&Math.max(...color.array)>.95)
 const flat=new THREE.PlaneGeometry(2,2);flat.rotateX(-Math.PI/2)
 // Exactly flat boundary, not floating-point rotated coordinates.
 const pos=flat.getAttribute('position');for(let i=0;i<pos.count;i++)pos.setY(i,0)
 bakeCanopyTint(flat);assert.ok([...flat.getAttribute('color').array].every(Number.isFinite))
 const view=Object.create(CityView.prototype) as any;view.root=new THREE.Group();view.shared=new Map()
 const material=new THREE.MeshStandardMaterial({vertexColors:true})
 const mesh=new THREE.Mesh(geometry,material);mesh.userData.pick='park';view.root.add(mesh)
 const plain=new THREE.Mesh(new THREE.BoxGeometry(),material);plain.position.x=5;view.root.add(plain)
 view.batchStatic()
 const batches=view.root.children as THREE.Mesh[]
 assert.ok(batches.every(m=>m.geometry.getAttribute('color')))
 assert.ok(batches.flatMap(m=>m.userData.pickRanges).some(r=>r.id==='park'))
 assert.ok(batches.some(m=>Math.min(...m.geometry.getAttribute('color').array)<.7))
 view.clear(view.root)
})

test('shared geometry with mixed vertex-color materials merges without attribute mismatch',()=>{
 const view=Object.create(CityView.prototype) as any;view.root=new THREE.Group();view.shared=new Map()
 const geometry=new THREE.BoxGeometry()
 const plain=new THREE.MeshStandardMaterial(),tinted=new THREE.MeshStandardMaterial({vertexColors:true})
 for(const material of [plain,tinted]) view.root.add(new THREE.Mesh(geometry,material))
 const colored=geometry.clone();bakeCanopyTint(colored)
 view.root.add(new THREE.Mesh(colored,plain),new THREE.Mesh(colored,tinted))
 view.batchStatic()
 assert.equal(view.root.children.length,2)
 for(const mesh of view.root.children) assert.equal(!!mesh.geometry.getAttribute('color'),mesh.material.vertexColors)
 view.clear(view.root)
})
