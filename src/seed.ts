import { getItem } from './catalog'
import { makeCity, uid } from './city'
import type { City, Place, Pt } from './types'

function road(city: City, catalogId: string, name: string, width: number, height: number, points: Pt[]): void {
  city.roads.push({ id: uid(catalogId), catalogId, name, width, height, points })
}

function beside(
  city: City,
  catalogId: string,
  name: string,
  along: number,
  roadCenter: number,
  roadWidth: number,
  axis: 'z' | 'x',
  side: 1 | -1,
): Place {
  const size = getItem(catalogId).anchor
  const cross = axis === 'z' ? size.width : size.length
  const centerCross = roadCenter + side * (roadWidth / 2 + cross / 2 + 3)
  const place: Place = {
    id: uid(catalogId),
    catalogId,
    name,
    x: axis === 'z' ? along : centerCross,
    z: axis === 'z' ? centerCross : along,
    length: size.length,
    width: size.width,
    height: size.height,
    rot: 0,
  }
  city.objects.push(place)
  return place
}

function cover(city: City, catalogId: string, name: string, places: Place[], pad: number): void {
  if (places.length === 0) return
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of places) {
    minX = Math.min(minX, p.x - p.length / 2)
    maxX = Math.max(maxX, p.x + p.length / 2)
    minZ = Math.min(minZ, p.z - p.width / 2)
    maxZ = Math.max(maxZ, p.z + p.width / 2)
  }
  city.zones.push({
    id: uid(catalogId),
    catalogId,
    name,
    x: (minX + maxX) / 2,
    z: (minZ + maxZ) / 2,
    length: maxX - minX + pad * 2,
    width: maxZ - minZ + pad * 2,
    height: 1,
    rot: 0,
  })
}

export function createSeed(): City {
  const city = makeCity()
  city.name = '未名滨海'
  city.rivers.push({
    id: uid('river'),
    catalogId: 'river',
    name: '通海河',
    width: 120,
    height: 6,
    points: [
      { x: 3980, z: 400 },
      { x: 3980, z: 5100 },
    ],
  })

  road(city, 'arterial', '西主干道', 32, 0, [
    { x: 700, z: 3200 },
    { x: 3900, z: 3200 },
  ])
  road(city, 'bridge', '河口大桥', 32, 8, [
    { x: 3900, z: 3200 },
    { x: 4060, z: 3200 },
  ])
  road(city, 'arterial', '东主干道', 32, 0, [
    { x: 4060, z: 3200 },
    { x: 7600, z: 3200 },
  ])
  road(city, 'elevated', '滨海高架', 48, 10, [
    { x: 900, z: 4300 },
    { x: 7400, z: 4300 },
  ])
  road(city, 'ramp', '西匝道', 10, 10, [
    { x: 1800, z: 4300 },
    { x: 1800, z: 3200 },
  ])
  road(city, 'ramp', '东匝道', 10, 10, [
    { x: 6400, z: 4300 },
    { x: 6400, z: 3200 },
  ])
  road(city, 'express', '西快速路', 48, 0, [
    { x: 800, z: 3900 },
    { x: 3900, z: 3900 },
  ])
  road(city, 'bridge', '快速路桥', 48, 12, [
    { x: 3900, z: 3900 },
    { x: 4060, z: 3900 },
  ])
  road(city, 'express', '东快速路', 48, 0, [
    { x: 4060, z: 3900 },
    { x: 7500, z: 3900 },
  ])
  road(city, 'local', '居住路', 16, 0, [
    { x: 900, z: 1500 },
    { x: 3400, z: 1500 },
  ])
  road(city, 'local', '居住联络', 16, 0, [
    { x: 1800, z: 1500 },
    { x: 1800, z: 3200 },
  ])
  road(city, 'local', '办公路', 16, 0, [
    { x: 1100, z: 2500 },
    { x: 3600, z: 2500 },
  ])
  road(city, 'local', '办公联络', 16, 0, [
    { x: 2000, z: 2500 },
    { x: 2000, z: 3200 },
  ])
  road(city, 'local', '厂区路', 20, 0, [
    { x: 4700, z: 2100 },
    { x: 7300, z: 2100 },
  ])
  road(city, 'local', '厂区联络', 20, 0, [
    { x: 5600, z: 2100 },
    { x: 5600, z: 3200 },
  ])
  road(city, 'local', '物流路', 20, 0, [
    { x: 5000, z: 3600 },
    { x: 7300, z: 3600 },
  ])
  road(city, 'local', '物流联络', 20, 0, [
    { x: 6400, z: 3200 },
    { x: 6400, z: 3600 },
  ])
  road(city, 'waterfront', '滨海路', 28, 0, [
    { x: 4300, z: 4700 },
    { x: 7600, z: 4700 },
  ])
  road(city, 'sea-approach', '港口引桥', 12, 10, [
    { x: 7000, z: 4300 },
    { x: 7000, z: 5050 },
  ])
  road(city, 'local', '滨河路', 12, 0, [
    { x: 4120, z: 2500 },
    { x: 4120, z: 3200 },
  ])

  const homes = [
    beside(city, 'res-high', '杉湾高层', 1300, 1500, 16, 'z', 1),
    beside(city, 'res-mid', '合院里', 2100, 1500, 16, 'z', 1),
    beside(city, 'res-low', '北岸住区', 2700, 1500, 16, 'z', -1),
    beside(city, 'res-talent', '星港公寓', 3200, 1500, 16, 'z', 1),
  ]
  const civic = [
    beside(city, 'school', '未名小学', 1000, 1500, 16, 'z', -1),
    beside(city, 'clinic', '社区医院', 2300, 1500, 16, 'z', -1),
    beside(city, 'fire', '消防站', 3050, 1500, 16, 'z', -1),
    beside(city, 'fire', '西岸消防', 1700, 1500, 16, 'z', 1),
    beside(city, 'park-community', '社区公园', 1650, 1500, 16, 'z', -1),
  ]
  const offices = [
    beside(city, 'office-a', '星港金融', 1400, 2500, 16, 'z', -1),
    beside(city, 'hq', '城脉总部', 2300, 2500, 16, 'z', -1),
    beside(city, 'lab', '临河科创', 3100, 2500, 16, 'z', -1),
  ]
  const shops = [
    beside(city, 'mall', '湾景商场', 1450, 2500, 16, 'z', 1),
    beside(city, 'retail', '回声商业', 2500, 2500, 16, 'z', 1),
  ]
  const plants = [
    beside(city, 'factory', '一号厂房', 5200, 2100, 20, 'z', -1),
    beside(city, 'hall', '联合车间', 6100, 2100, 20, 'z', -1),
    beside(city, 'pilot', '中试楼', 7000, 2100, 20, 'z', -1),
    beside(city, 'substation', '园区变电站', 4900, 2100, 20, 'z', 1),
    beside(city, 'ind-support', '厂区配套', 5550, 2100, 20, 'z', 1),
    beside(city, 'fire', '厂区消防', 6400, 2100, 20, 'z', 1),
  ]
  const logistics = [
    beside(city, 'wh', '高标库', 5300, 3600, 20, 'z', 1),
    beside(city, 'hub', '分拨中心', 6300, 3600, 20, 'z', 1),
    beside(city, 'cold', '冷链仓', 7100, 3600, 20, 'z', -1),
    beside(city, 'dispatch', '调度中心', 5000, 3600, 20, 'z', -1),
    beside(city, 'yard', '集装箱堆场', 6900, 4700, 28, 'z', -1),
  ]
  city.objects.push({
    id: uid('wharf'),
    catalogId: 'wharf',
    name: '件杂货码头',
    x: 6200,
    z: 4920,
    length: 32,
    width: 16,
    height: 8,
    rot: 0,
  })
  city.objects.push({
    id: uid('berth'),
    catalogId: 'berth',
    name: '集装箱泊位',
    x: 7000,
    z: 4960,
    length: 90,
    width: 36,
    height: 8,
    rot: 0,
  })
  const waterPark: Place = {
    id: uid('park-water'),
    catalogId: 'park-water',
    name: '河口公园',
    x: 4076,
    z: 2860,
    length: 64,
    width: 40,
    height: 10,
    rot: 0,
  }
  city.objects.push(waterPark)
  beside(city, 'green', '防护绿地', 4760, 2100, 20, 'z', 1)
  beside(city, 'park-major', '中央公园', 3480, 2500, 16, 'z', -1)

  cover(city, 'zone-home', '北岸居住社区', [...homes, ...civic], 20)
  cover(city, 'zone-office', '星港商务', offices, 12)
  cover(city, 'zone-commerce', '湾景商业', shops, 12)
  cover(city, 'zone-industry', '东岸工业园', plants, 24)
  cover(city, 'zone-logistics', '临港物流园', logistics, 24)
  cover(city, 'zone-eco', '河口生态带', [waterPark], 16)
  return city
}
