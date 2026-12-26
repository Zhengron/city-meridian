import assert from 'node:assert/strict'
import test from 'node:test'
import { clampSize, getItem, measure } from '../src/catalog.ts'
import { makeCity, uid } from '../src/city.ts'
import { createCbd } from '../src/cbd.ts'
import { createSeed } from '../src/seed.ts'
import { simulate } from '../src/sim.ts'
import type { City, Place } from '../src/types.ts'

function city(): City {
  return makeCity(80, 50)
}

function addRoad(target: City, catalogId: string, width: number, height: number, points: { x: number; z: number }[]): void {
  target.roads.push({ id: uid(catalogId), catalogId, name: catalogId, width, height, points })
}

function put(target: City, catalogId: string, x: number, z: number, length: number, width: number, height: number): Place {
  const place: Place = { id: uid(catalogId), catalogId, name: catalogId, x, z, length, width, height, rot: 0 }
  target.objects.push(place)
  return place
}

test('中型建议在现实理论上限之内，上限高于建议', () => {
  const office = getItem('office-a')
  const medium = office.suggestions.find((s) => s.id === 'm')
  assert.ok(medium)
  assert.equal(medium.length, office.anchor.length)
  assert.ok(office.max.height > office.anchor.height)
  assert.equal(office.max.height, 1000)
  assert.equal(office.max.length, 1200)
  const clamped = clampSize('office-a', { length: 5000, width: 2, height: 4000 })
  assert.equal(clamped.length, 1200)
  assert.equal(clamped.width, 4)
  assert.equal(clamped.height, 1000)
  const elevated = getItem('elevated')
  assert.equal(elevated.max.height, 270)
  assert.equal(elevated.max.width, 150)
  assert.ok(elevated.suggestions.some((s) => s.height === 8))
})

test('容量随占地和高度增大，不锁在中型数字', () => {
  const base = measure('office-a', getItem('office-a').anchor)
  const wider = measure('office-a', { ...getItem('office-a').anchor, length: getItem('office-a').anchor.length * 2 })
  assert.ok(Math.abs(wider.jobs - base.jobs * 2) < 1)
  const taller = measure('office-a', { ...getItem('office-a').anchor, height: getItem('office-a').anchor.height * 2 })
  assert.ok(taller.floors > base.floors)
  assert.ok(taller.jobs > base.jobs * 1.8)
})

test('未开口的住宅不产生人口', () => {
  const map = city()
  put(map, 'res-mid', 200, 200, 32, 32, 21)
  const sim = simulate(map)
  const report = Object.values(sim.buildings)[0]
  assert.equal(report.open, false)
  assert.equal(report.effectiveResidents, 0)
  assert.ok(report.alerts.includes('未开口'))
})

test('河流切断地面路，桥梁和高架可以恢复', () => {
  const map = city()
  addRoad(map, 'arterial', 20, 0, [
    { x: 40, z: 180 },
    { x: 1100, z: 180 },
  ])
  map.rivers.push({
    id: uid('river'),
    catalogId: 'river',
    name: '河',
    width: 36,
    height: 4,
    points: [
      { x: 560, z: 80 },
      { x: 560, z: 320 },
    ],
  })
  put(map, 'res-mid', 160, 205, 30, 24, 21)
  put(map, 'office-a', 900, 205, 32, 24, 88)
  const blocked = simulate(map)
  assert.ok(blocked.kpis.jobFill < 0.15)

  map.roads[0].catalogId = 'bridge'
  map.roads[0].height = 8
  const bridged = simulate(map)
  assert.ok(bridged.kpis.jobFill > 0.8)

  map.roads[0].catalogId = 'arterial'
  map.roads[0].height = 0
  addRoad(map, 'elevated', 24, 10, [
    { x: 80, z: 80 },
    { x: 1000, z: 80 },
  ])
  addRoad(map, 'ramp', 8, 10, [
    { x: 160, z: 80 },
    { x: 160, z: 180 },
  ])
  addRoad(map, 'ramp', 8, 10, [
    { x: 900, z: 80 },
    { x: 900, z: 180 },
  ])
  const flown = simulate(map)
  assert.ok(flown.kpis.jobFill > 0.8)
})

test('厂房出货依赖路网可达的仓库', () => {
  const map = city()
  addRoad(map, 'local', 16, 0, [
    { x: 40, z: 200 },
    { x: 700, z: 200 },
  ])
  const factory = put(map, 'factory', 120, 227, 64, 32, 12)
  put(map, 'substation', 240, 219, 32, 16, 8)
  const alone = simulate(map)
  const aloneReport = alone.buildings[factory.id]
  assert.ok(aloneReport.alerts.includes('产成品积压'))
  assert.ok(alone.kpis.shipped < 1)

  put(map, 'wh', 460, 235, 64, 48, 18)
  const linked = simulate(map)
  assert.ok(linked.kpis.shipped > 40)
  assert.ok(!linked.buildings[factory.id].alerts.includes('产成品积压'))
})

test('缺电减半，总部在 200 米内加成', () => {
  const map = city()
  addRoad(map, 'local', 16, 0, [
    { x: 40, z: 200 },
    { x: 800, z: 200 },
  ])
  const factory = put(map, 'factory', 160, 227, 64, 32, 12)
  const dark = simulate(map)
  assert.ok(Math.abs(dark.buildings[factory.id].output - 24) < 0.5)
  put(map, 'substation', 280, 219, 32, 16, 8)
  const powered = simulate(map)
  assert.ok(Math.abs(powered.buildings[factory.id].output - 48) < 0.5)
  put(map, 'hq', 300, 173, 48, 32, 56)
  const boosted = simulate(map)
  assert.ok(boosted.buildings[factory.id].output > 52)
  assert.ok(boosted.buildings[factory.id].output < 56)
})

test('绿地消除工居干扰，贴绿地消除高架噪声', () => {
  const map = city()
  addRoad(map, 'local', 12, 0, [
    { x: 40, z: 40 },
    { x: 400, z: 40 },
  ])
  const home = put(map, 'res-low', 80, 80, 20, 20, 9)
  const factory = put(map, 'factory', 80, 170, 24, 20, 12)
  const conflict = simulate(map)
  assert.ok(conflict.buildings[home.id].alerts.includes('工居干扰'))
  put(map, 'green', 80, 125, 40, 90, 6)
  const calmed = simulate(map)
  assert.ok(!calmed.buildings[home.id].alerts.includes('工居干扰'))

  const noisy = city()
  addRoad(noisy, 'local', 12, 0, [
    { x: 20, z: 80 },
    { x: 200, z: 80 },
  ])
  addRoad(noisy, 'express', 40, 0, [
    { x: 20, z: 140 },
    { x: 220, z: 140 },
  ])
  const resident = put(noisy, 'res-low', 80, 104, 24, 16, 9)
  assert.ok(simulate(noisy).buildings[resident.id].alerts.includes('交通噪声'))
  put(noisy, 'green', 80, 88, 30, 20, 6)
  assert.ok(!simulate(noisy).buildings[resident.id].alerts.includes('交通噪声'))
})

test('示例城市能通勤、出货并海运', () => {
  const sim = simulate(createSeed())
  const closed = Object.values(sim.buildings).filter((b) => b.alerts.includes('未开口') || b.alerts.includes('未靠海'))
  assert.deepEqual(
    closed.map((b) => b.id),
    [],
  )
  assert.ok(sim.kpis.population > 400)
  assert.ok(sim.kpis.jobFill > 0.75, `jobFill ${sim.kpis.jobFill}`)
  assert.ok(sim.kpis.shipFill > 0.7, `shipFill ${sim.kpis.shipFill}`)
  assert.ok(sim.kpis.sea > 0, `sea ${sim.kpis.sea}`)
})

test('星湾社区是已建成的 CBD 街区', () => {
  const city = createCbd()
  assert.equal(city.name, '星湾社区')
  const sim = simulate(city)
  const bad = Object.values(sim.buildings).filter((b) => b.alerts.includes('未开口') || b.alerts.includes('用途混杂') || b.alerts.includes('消防未覆盖'))
  assert.deepEqual(
    bad.map((b) => b.alerts),
    [],
  )
  assert.ok(sim.kpis.population >= 8000, `population ${sim.kpis.population}`)
  assert.ok(sim.kpis.jobFill > 0.9, `jobFill ${sim.kpis.jobFill}`)
  assert.ok(sim.kpis.shopFill > 0.9, `shopFill ${sim.kpis.shopFill}`)
  assert.ok(sim.kpis.schoolFill > 0.9, `schoolFill ${sim.kpis.schoolFill}`)
  assert.ok(sim.kpis.deliverFill > 0.9, `deliverFill ${sim.kpis.deliverFill}`)
  const tall = city.objects.filter((o) => o.height >= 100)
  assert.ok(tall.length >= 8)
})

import { MinHeap } from '../src/min-heap.ts'
test('最小堆覆盖空队列、重复优先级、长队列与交错操作', () => {
  const heap = new MinHeap()
  assert.equal(heap.pop(), undefined)
  const values = Array.from({ length: 10000 }, (_, i) => (i * 7919) % 997)
  values.forEach((d, i) => heap.push({ i, d }))
  for (const d of values.sort((a, b) => a - b)) assert.equal(heap.pop()?.d, d)
  assert.equal(heap.length, 0)
  heap.push({ i: 1, d: 4 }); heap.push({ i: 2, d: 2 })
  assert.equal(heap.pop()?.i, 2)
  heap.push({ i: 3, d: 1 })
  assert.equal(heap.pop()?.i, 3)
  assert.equal(heap.pop()?.i, 1)
  assert.equal(heap.pop(), undefined)
})

test('紧凑三片区无建筑重叠且工业产运完整', () => {
  const map=createCbd()
  for(let i=0;i<map.objects.length;i++) for(let j=i+1;j<map.objects.length;j++) {
    const a=map.objects[i],b=map.objects[j]
    assert.ok(Math.abs(a.x-b.x)>=(a.length+b.length)/2-.01 || Math.abs(a.z-b.z)>=(a.width+b.width)/2-.01, `${a.name} overlaps ${b.name}`)
  }
  assert.ok(map.objects.filter(p=>getItem(p.catalogId).flags.factory).length>=4)
  const result=simulate(map)
  assert.ok(result.kpis.shipFill>.99)
  assert.equal(result.kpis.alerts,0)
})

test('八个街坊全部填充建筑且保留道路退界',()=>{
  const c=createCbd()
  for(const x of [1500,1800,2100,2400]) for(const z of [1600,1930]) {
    const inside=c.objects.filter(p=>p.x>x && p.x<x+300 && p.z>z && p.z<z+330)
    assert.ok(inside.reduce((sum,p)=>sum+p.length*p.width,0)/(300*330)>=.28, `街坊占地密度不足 ${x},${z}`)
    assert.ok(inside.length>=12, `街坊 ${x},${z}: ${inside.length}`)
    for(const p of inside) {
      assert.ok(Math.abs(p.z-(z+165))>=p.width/2+9, `内部道路退界 ${p.name}`)
      assert.ok(p.x-p.length/2>=x+12 && p.x+p.length/2<=x+288)
      assert.ok(p.z-p.width/2>=z+12 && p.z+p.width/2<=z+318)
    }
  }
})
