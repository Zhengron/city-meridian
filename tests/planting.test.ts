import assert from 'node:assert/strict'
import test from 'node:test'
import {parkPlants,parkPaths,pathClearance} from '../src/planting.ts'
test('植物群落稳定随机、边界及步道避让',()=>{
  for(const [l,w] of [[10,10],[30,60],[160,100],[800,600]]) {
    const plants=parkPlants(l,w,'park-a')
    assert.deepEqual(plants,parkPlants(l,w,'park-a'))
    assert.ok(plants.length<=720)
    for(const p of plants) {
      assert.ok(Math.abs(p.x)+p.radius<=l/2)
      assert.ok(Math.abs(p.z)+p.radius<=w/2)
      assert.ok(pathClearance(p.x,p.z,parkPaths(l,w))>=p.radius)
      assert.ok(parkPaths(l,w).length>=5)
    }
  }
  const plants=parkPlants(160,100,'a')
  assert.ok(plants.some(p=>p.shrub)&&plants.some(p=>!p.shrub))
  assert.notDeepEqual(plants,parkPlants(160,100,'b'))
  for(const n of [0,-1,NaN,Infinity]) assert.deepEqual(parkPlants(n,100,'x'),[])
})


test('中央公园形成密植群落，保留草坪与乔灌层次',()=>{
  for(const seed of ['central-a','central-b','central-c']) {
    const plants=parkPlants(440,242,seed)
    assert.ok(plants.length>=650)
    assert.ok(plants.filter(p=>!p.shrub).length>=350)
    for(const p of plants) {
      assert.ok(((p.x-440*.18)/(440*.16))**2+((p.z-242*.12)/(242*.13))**2>=1)
    }
  }
})
