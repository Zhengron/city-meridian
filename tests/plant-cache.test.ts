import test from 'node:test'
import assert from 'node:assert/strict'
import { PlantCache } from '../src/plant-cache.ts'
import { parkPlants } from '../src/planting.ts'
test('植物缓存复用稳定布局、变更尺寸种子失效及LRU淘汰',()=>{
 const cache=new PlantCache(2)
 const a=cache.get(40,60,'a'),b=cache.get(40,60,'b')
 assert.deepEqual(a,parkPlants(40,60,'a'))
 assert.equal(cache.get(40,60,'a'),a)
 cache.get(50,60,'a')
 assert.equal(cache.get(40,60,'a'),a)
 assert.notEqual(cache.get(40,60,'b'),b)
 assert.equal(Object.isFrozen(a),true)
 assert.ok(a.every(Object.isFrozen))
 assert.deepEqual(cache.get(0,0,'empty'),[])
 const defaults=new PlantCache()
 assert.equal(defaults.get(20,20,'x'),defaults.get(20,20,'x'))
 for(const n of [0,-1,NaN,Infinity,1.5]) assert.throws(()=>new PlantCache(n),RangeError)
})
