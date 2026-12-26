import { getItem } from './catalog'
import { makeCity, uid } from './city'
import type { City, Place, Pt } from './types'

export interface Pose {
  eye: [number, number, number]
  at: [number, number, number]
  focal: number
  fog: [number, number]
}

/** 站在星湾大道南侧车道，24 mm 看向北侧塔楼。机位在西市集和商场之间的路面上。 */
export const CBD_POSE: Pose = {
  eye: [1350, 650, 2840],
  at: [2080, 0, 2000],
  focal: 24,
  fog: [1600, 5000],
}

/** 未名滨海的片区总览。 */
export const COAST_POSE: Pose = {
  eye: [2800, 2200, 1400],
  at: [4200, 0, 2800],
  focal: 24,
  fog: [1600, 8000],
}

function road(city: City, catalogId: string, name: string, width: number, points: Pt[]): void {
  city.roads.push({ id: uid(catalogId), catalogId, name, width, height: 0, points })
}

function block(
  city: City,
  catalogId: string,
  name: string,
  x: number,
  z: number,
  length: number,
  width: number,
  height: number,
  rot = 0,
): Place {
  const place: Place = { id: uid(catalogId), catalogId, name, x, z, length, width, height, rot }
  city.objects.push(place)
  return place
}

/** 道路沿 x，建筑长向沿街，depth 是进深。 */
function rowEW(
  city: City,
  roadZ: number,
  roadW: number,
  side: 1 | -1,
  startX: number,
  gap: number,
  items: { id: string; name: string; length: number; depth: number; height: number }[],
): Place[] {
  const out: Place[] = []
  let cursor = startX
  for (const it of items) {
    const x = cursor + it.length / 2
    const z = roadZ + side * (roadW / 2 + it.depth / 2 + 3)
    out.push(block(city, it.id, it.name, x, z, it.length, it.depth, it.height, side === 1 ? 180 : 0))
    cursor += it.length + gap
  }
  return out
}

function cover(city: City, catalogId: string, name: string, places: Place[], pad: number): void {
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

type RowItem = { id: string; name: string; length: number; depth: number; height: number }

const HOME_A: RowItem[] = [
  { id: 'res-high', name: '云杉府', length: 48, depth: 24, height: 96 },
  { id: 'res-high', name: '北苑一号', length: 52, depth: 24, height: 90 },
  { id: 'res-mid', name: '里仁里', length: 40, depth: 22, height: 21 },
]
const HOME_B: RowItem[] = [
  { id: 'res-high', name: '塔院', length: 48, depth: 26, height: 102 },
  { id: 'res-high', name: '合院', length: 56, depth: 24, height: 93 },
  { id: 'res-talent', name: '合署公寓', length: 40, depth: 20, height: 54 },
]
const HOME_C: RowItem[] = [
  { id: 'res-high', name: '东庭', length: 48, depth: 24, height: 87 },
  { id: 'res-high', name: '浦院', length: 44, depth: 24, height: 78 },
  { id: 'res-mid', name: '南里', length: 36, depth: 20, height: 18 },
]

export function createCbd(): City {
  const city = makeCity()
  city.name = '星湾社区'
  city.clockMin = 15 * 60 + 20

  const ns = (x: number, name: string, width: number) =>
    road(city, 'local', name, width, [
      { x, z: 1460 },
      { x, z: 2500 },
    ])
  ns(1500, '西浦路', 16)
  ns(1840, '云启路', 16)
  ns(2180, '星湾中路', 18)
  ns(2500, '合署路', 16)
  ns(2780, '东浦路', 14)

  road(city, 'local', '北苑路', 14, [
    { x: 1460, z: 1540 },
    { x: 2820, z: 1540 },
  ])
  road(city, 'local', '里仁路', 16, [
    { x: 1460, z: 1680 },
    { x: 2820, z: 1680 },
  ])
  road(city, 'local', '中苑路', 14, [
    { x: 1460, z: 1820 },
    { x: 2820, z: 1820 },
  ])
  road(city, 'local', '苑南路', 14, [
    { x: 1460, z: 1960 },
    { x: 2820, z: 1960 },
  ])
  road(city, 'local', '塔后路', 12, [
    { x: 1520, z: 2198 },
    { x: 2760, z: 2198 },
  ])
  road(city, 'arterial', '星湾大道', 32, [
    { x: 1400, z: 2260 },
    { x: 2920, z: 2260 },
  ])
  road(city, 'local', '商街', 16, [
    { x: 1460, z: 2420 },
    { x: 2820, z: 2420 },
  ])
  road(city, 'walk', '星湾步行街', 10, [
    { x: 2010, z: 1968 },
    { x: 2010, z: 2148 },
  ])

  const offices = [
    ...rowEW(city, 2260, 32, -1, 1540, 12, [
      { id: 'hq', name: '星湾中心', length: 48, depth: 34, height: 196 },
      { id: 'office-a', name: '云启大厦', length: 42, depth: 32, height: 140 },
      { id: 'office-a', name: '金岸国际', length: 36, depth: 32, height: 112 },
    ]),
    ...rowEW(city, 2260, 32, -1, 1880, 12, [
      { id: 'office-a', name: '北辰大厦', length: 44, depth: 34, height: 168 },
      { id: 'lab', name: '合署科创', length: 36, depth: 28, height: 72 },
      { id: 'office-a', name: '远峰', length: 40, depth: 32, height: 124 },
    ]),
    ...rowEW(city, 2260, 32, -1, 2220, 12, [
      { id: 'mixed', name: '星澜综合体', length: 52, depth: 36, height: 80 },
      { id: 'office-a', name: '东座', length: 40, depth: 32, height: 108 },
      { id: 'office-a', name: '天际中心', length: 44, depth: 34, height: 176 },
    ]),
    ...rowEW(city, 2260, 32, -1, 2540, 10, [
      { id: 'office-a', name: '浦江大厦', length: 40, depth: 30, height: 96 },
      { id: 'office-a', name: '晨湾', length: 36, depth: 28, height: 72 },
    ]),
    ...rowEW(city, 2198, 12, -1, 1560, 14, [
      { id: 'office-a', name: '云庭', length: 40, depth: 28, height: 88 },
      { id: 'office-a', name: '澜湾', length: 36, depth: 26, height: 64 },
    ]),
    ...rowEW(city, 2198, 12, -1, 1900, 14, [
      { id: 'office-a', name: '双玺', length: 42, depth: 28, height: 104 },
      { id: 'office-a', name: '中环', length: 36, depth: 26, height: 76 },
    ]),
    ...rowEW(city, 2198, 12, -1, 2240, 14, [
      { id: 'office-a', name: '南座', length: 40, depth: 28, height: 92 },
      { id: 'office-a', name: '和光', length: 34, depth: 26, height: 60 },
    ]),
  ]

  const shops = [
    ...rowEW(city, 2260, 32, 1, 1540, 8, [
      { id: 'retail', name: '街角铺', length: 36, depth: 16, height: 12 },
      { id: 'retail', name: '里弄商业', length: 48, depth: 18, height: 16 },
      { id: 'retail', name: '西市集', length: 40, depth: 16, height: 12 },
    ]),
    ...rowEW(city, 2260, 32, 1, 1900, 8, [
      { id: 'mall', name: '星湾商场', length: 96, depth: 48, height: 28 },
    ]),
    ...rowEW(city, 2260, 32, 1, 2240, 8, [
      { id: 'retail', name: '东市集', length: 44, depth: 18, height: 16 },
      { id: 'retail', name: '午后咖啡', length: 28, depth: 14, height: 8 },
      { id: 'culture', name: '社区文化馆', length: 40, depth: 28, height: 18 },
    ]),
    ...rowEW(city, 2420, 16, -1, 1560, 10, [
      { id: 'retail', name: '商街西铺', length: 40, depth: 16, height: 12 },
      { id: 'retail', name: '生活馆', length: 36, depth: 16, height: 12 },
    ]),
    ...rowEW(city, 2420, 16, -1, 2240, 10, [
      { id: 'retail', name: '商街东铺', length: 48, depth: 16, height: 12 },
      { id: 'retail', name: '社区食堂', length: 32, depth: 16, height: 8 },
    ]),
  ]

  const homes = [
    ...rowEW(city, 1540, 14, -1, 1540, 10, HOME_A),
    ...rowEW(city, 1540, 14, 1, 1540, 10, HOME_B),
    ...rowEW(city, 1540, 14, -1, 1880, 10, HOME_C),
    ...rowEW(city, 1540, 14, 1, 1880, 10, [
      { id: 'res-high', name: '云栖', length: 52, depth: 24, height: 99 },
      { id: 'res-high', name: '北里', length: 48, depth: 24, height: 84 },
    ]),
    ...rowEW(city, 1540, 14, -1, 2220, 10, [
      { id: 'res-high', name: '中浦府', length: 48, depth: 24, height: 90 },
      { id: 'res-mid', name: '苑北', length: 36, depth: 22, height: 21 },
    ]),
    ...rowEW(city, 1680, 16, -1, 1540, 8, [
      { id: 'school', name: '星湾小学', length: 64, depth: 36, height: 16 },
      { id: 'res-high', name: '里仁府', length: 48, depth: 24, height: 93 },
      { id: 'res-talent', name: '人才公寓', length: 36, depth: 18, height: 48 },
    ]),
    ...rowEW(city, 1680, 16, 1, 1560, 8, HOME_A.map((it, i) => ({ ...it, name: ['杉南', '里仁二号', '多层院'][i] ?? it.name }))),
    ...rowEW(city, 1680, 16, -1, 1880, 10, [
      { id: 'res-high', name: '公园府', length: 56, depth: 26, height: 108 },
      { id: 'res-high', name: '中央院', length: 48, depth: 24, height: 96 },
    ]),
    ...rowEW(city, 1680, 16, 1, 1880, 10, [
      { id: 'res-high', name: '青梧里', length: 52, depth: 24, height: 87 },
      { id: 'res-mid', name: '梧桐院', length: 40, depth: 22, height: 21 },
    ]),
    ...rowEW(city, 1680, 16, -1, 2220, 10, [
      { id: 'clinic', name: '社区医院', length: 48, depth: 32, height: 24 },
      { id: 'res-high', name: '东里', length: 48, depth: 24, height: 81 },
    ]),
    ...rowEW(city, 1680, 16, 1, 2220, 10, [
      { id: 'res-high', name: '合署里', length: 44, depth: 24, height: 75 },
      { id: 'res-talent', name: '东岸公寓', length: 36, depth: 18, height: 42 },
    ]),
    ...rowEW(city, 1820, 14, -1, 1540, 10, [
      { id: 'res-high', name: '中苑北', length: 48, depth: 24, height: 84 },
      { id: 'res-mid', name: '中苑里', length: 36, depth: 20, height: 18 },
    ]),
    ...rowEW(city, 1820, 14, 1, 1540, 10, [
      { id: 'school', name: '北苑小学', length: 56, depth: 32, height: 16 },
      { id: 'res-high', name: '学府', length: 48, depth: 24, height: 90 },
    ]),
    ...rowEW(city, 1820, 14, -1, 2220, 10, [
      { id: 'res-high', name: '苑东', length: 48, depth: 24, height: 78 },
      { id: 'res-mid', name: '小院', length: 32, depth: 20, height: 15 },
    ]),
    ...rowEW(city, 1960, 14, -1, 1540, 12, [
      { id: 'res-high', name: '苑南府', length: 52, depth: 24, height: 96 },
      { id: 'res-high', name: '望湖', length: 48, depth: 24, height: 84 },
    ]),
    ...rowEW(city, 1960, 14, -1, 2220, 12, [
      { id: 'res-high', name: '南庭', length: 48, depth: 24, height: 90 },
      { id: 'res-talent', name: '南岸公寓', length: 40, depth: 18, height: 45 },
    ]),
    ...rowEW(city, 1960, 14, 1, 2280, 8, [{ id: 'fire', name: '东苑消防', length: 28, depth: 16, height: 8 }]),
  ]

  const fires = [
    ...rowEW(city, 1540, 14, 1, 2240, 8, [{ id: 'fire', name: '北苑消防', length: 28, depth: 18, height: 8 }]),
    ...rowEW(city, 1680, 16, 1, 1524, 8, [{ id: 'fire', name: '里仁消防', length: 26, depth: 16, height: 8 }]),
    ...rowEW(city, 1820, 14, -1, 1880, 8, [{ id: 'fire', name: '中苑消防', length: 26, depth: 16, height: 8 }]),
    ...rowEW(city, 1960, 14, -1, 1860, 8, [{ id: 'fire', name: '苑南消防', length: 28, depth: 18, height: 8 }]),
  ]

  block(city, 'park-major', '星湾中央公园', 2010, 2050, 220, 160, 14)
  block(city, 'plaza', '星湾广场', 2620, 2179, 40, 20, 1)

  const cold = rowNS(city, 2780, 14, 1, 2000, 16, [
    { id: 'cold', name: '社区冷链', front: 96, depth: 80, height: 22 },
    { id: 'wh', name: '社区仓', front: 64, depth: 48, height: 16 },
  ])

  cover(city, 'zone-office', '星湾商务', offices, 8)
  cover(city, 'zone-commerce', '星湾商业', shops.filter((s) => s.catalogId === 'retail' || s.catalogId === 'mall'), 6)
  cover(city, 'zone-home', '里仁住区', homes.filter((s) => s.catalogId.startsWith('res-')), 6)
  cover(city, 'zone-logistics', '社区配送', cold, 8)
  void fires
  compactDistricts(city)
  eightBlocks(city)
  return city
}

/** 道路沿 z，front 是沿街面宽，depth 是进深。side +1 在路东。 */
function rowNS(
  city: City,
  roadX: number,
  roadW: number,
  side: 1 | -1,
  startZ: number,
  gap: number,
  items: { id: string; name: string; front: number; depth: number; height: number }[],
): Place[] {
  const out: Place[] = []
  let cursor = startZ
  for (const it of items) {
    const z = cursor + it.front / 2
    const x = roadX + side * (roadW / 2 + it.depth / 2 + 3)
    out.push(block(city, it.id, it.name, x, z, it.depth, it.front, it.height))
    cursor += it.front + gap
  }
  return out
}

/** Three connected precincts: residential north, commercial south, industry east. */
function compactDistricts(city: City): void {
  const existing = city.objects.filter(p => !['park-major','plaza','fire'].includes(p.catalogId))
  city.objects = []
  city.roads = []
  city.zones = []
  const avenue = (z: number, name: string, left=1500, right=2140, width=18) => road(city, 'local', name, width, [{x:left,z},{x:right,z}])
  for (const x of [1500,1700,1900,2140]) road(city,'local','街区联络路',18,[{x,z:1490},{x,z:2520}])
  for (const z of [1560,1700,1840]) avenue(z,'里仁生活街')
  avenue(2080,'星湾大道',1500,3000,24)
  for (const z of [2260,2440,2520]) avenue(z,'商业街坊横街')
  avenue(1490,'生活街坊北环')
  const pack = (places: Place[], roads: number[], start=1540, end=2080, roadWidth=18) => {
    const boundaries = start < 2200 ? [1700,1900,end+40] : [2690,end+40]
    let face=0, bay=0, cursor=start
    for (const p of places) {
      if (cursor+p.length>Math.min(end,boundaries[bay]-22)) {
        bay++
        if (bay>=boundaries.length) { face++; bay=0; cursor=start }
        else cursor=boundaries[bay-1]+22
      }
      if (cursor+p.length>Math.min(end,boundaries[bay]-22)) throw new Error('建筑超出街坊宽度')
      if (face>=roads.length*2) throw new Error('街区容量不足')
      const side = face%2===0 ? -1 : 1
      p.x=cursor+p.length/2
      p.z=roads[Math.floor(face/2)]+side*(roadWidth/2+p.width/2+3)
      p.rot=side===1 ? 180 : 0
      city.objects.push(p)
      cursor+=p.length+9
    }
  }
  pack(existing.filter(p=>getItem(p.catalogId).flags.expectZone==='zone-office'),[2080,2260],1540,2080,24)
  pack(existing.filter(p=>['retail','mall','culture'].includes(p.catalogId)),[2440])
  pack(existing.filter(p=>!['zone-office','zone-logistics'].includes(getItem(p.catalogId).flags.expectZone ?? '') && !['retail','mall','culture'].includes(p.catalogId)),[1560,1700,1840])
  for (const z of [1560,1700,1840]) for (const x of [1525,2110]) block(city,'fire','生活区消防',x,z+23,26,16,8)
  block(city,'park-major','星湾中央公园',2010,1955,202,130,14)
  block(city,'plaza','商业街口广场',2110,2350,34,34,1)
  for (const x of [2380,2690,3000]) road(city,'local','产业联络路',20,[{x,z:1930},{x,z:2420}])
  for (const z of [1930,2000,2300,2420]) avenue(z,'产业园路',2380,3000,20)
  const industrial: Place[] = []
  for (const [i,id] of ['factory','factory','hall','pilot','substation','ind-support'].entries()) {
    const size=getItem(id).anchor
    industrial.push({id:uid(id),catalogId:id,name:`星湾产业园·${getItem(id).name}${i+1}`,x:0,z:0,rot:0,...size})
  }
  block(city,'substation','产业西配电',2405,1975,26,24,8)
  pack(industrial,[2000],2420,2940,20)
  pack([...existing.filter(p=>getItem(p.catalogId).flags.expectZone==='zone-logistics'), {id:uid('wh'),catalogId:'wh',name:'产业成品仓',x:0,z:0,rot:0,length:96,width:64,height:24}],[2300],2420,2940,20)
  for (const z of [2000,2300]) for (const x of [2405,2970]) block(city,'fire','产业消防',x,z+23,26,16,8)
  for (const p of city.objects) {
    const zone=getItem(p.catalogId).flags.expectZone
    if (zone) cover(city,zone,zone==='zone-industry'?'星湾产业':zone==='zone-office'?'星湾商务':zone==='zone-commerce'?'星湾商业':'配套片区',[p],1)
  }
}

function eightBlocks(city: City): void {
  const all=city.objects.filter(p=>!['fire','park-major','plaza'].includes(p.catalogId))
  city.objects=[]; city.roads=[]; city.zones=[]
  const xs=[1500,1800,2100,2400,2700], zs=[1600,1930,2260]
  for(const x of xs) road(city,'local','街坊纵街',18,[{x,z:1600},{x,z:2260}])
  for(const z of zs) road(city,'local',z===2260?'星湾大道':'街坊横街',18,[{x:1500,z},{x:2700,z}])
  type Cell={x:number;z:number;objects:Place[]}
  const cells:Cell[]=xs.slice(0,4).flatMap(x=>zs.slice(0,2).map(z=>({x,z,objects:[]})))
  const fits=(p:Place,c:Cell)=>p.x-p.length/2>=c.x+12 && p.x+p.length/2<=c.x+288 && p.z-p.width/2>=c.z+12 && p.z+p.width/2<=c.z+318 && !c.objects.some(b=>Math.abs(p.x-b.x)<(p.length+b.length)/2+7 && Math.abs(p.z-b.z)<(p.width+b.width)/2+7)
  const put=(p:Place,c:Cell)=>{
    const candidates:{x:number;z:number;rot:number}[]=[]
    for(let t=20;t<290;t+=4) {
      candidates.push({x:c.x+t+p.length/2,z:c.z+12+p.width/2,rot:180},{x:c.x+t+p.length/2,z:c.z+318-p.width/2,rot:0})
      candidates.push({x:c.x+12+p.length/2,z:c.z+t+p.width/2,rot:0},{x:c.x+288-p.length/2,z:c.z+t+p.width/2,rot:0})
    }
    for(const q of candidates) {Object.assign(p,q);if(Math.abs(p.z-(c.z+165)) < p.width/2+42) continue; if(fits(p,c)){c.objects.push(p);city.objects.push(p);return true}}
    return false
  }
  // Reserve emergency access at opposite corners before packing street walls.
  for(const c of cells) for(const [x,z] of [[c.x+30,c.z+24],[c.x+270,c.z+306]]) {
    const p:Place={id:uid('fire'),catalogId:'fire',name:'街坊消防',x,z,length:26,width:16,height:8,rot:0}
    c.objects.push(p);city.objects.push(p)
  }
  const groups=[all.filter(p=>!['zone-office','zone-commerce','zone-industry','zone-logistics'].includes(getItem(p.catalogId).flags.expectZone??'') && p.catalogId!=='culture' || getItem(p.catalogId).flags.home),all.filter(p=>['zone-office','zone-commerce'].includes(getItem(p.catalogId).flags.expectZone??'') || p.catalogId==='culture'),all.filter(p=>['zone-industry','zone-logistics'].includes(getItem(p.catalogId).flags.expectZone??''))]
  const areas=[cells.slice(0,4),cells.slice(4,6),cells.slice(6,8)]
  groups.forEach((places,g)=>{
    places.sort((a,b)=>b.length*b.width-a.length*a.width)
    for(const p of places) {
      const ordered=areas[g].slice().sort((a,b)=>a.objects.length-b.objects.length)
      if(!ordered.some(c=>put(p,c))) throw new Error('街坊容量不足: '+p.name)
    }
    // Fill remaining street frontage with district-appropriate buildings.
    for(const c of areas[g]) for(let i=0;i<32;i++) {
      const id=g===2 ? (i%3===0?'substation':'wh') : g===1 ? (i%2===0?'retail':'office-a') : 'retail'
      const p:Place={id:uid(id),catalogId:id,name:`街坊配套${g}-${i}`,x:0,z:0,length:g===2?36:28,width:20,height:id==='office-a'?48:12,rot:0}
      if(!put(p,c)) break
    }
  })
  // Interior access streets generate buildable lots instead of leaving empty block cores.
  for (const [index,c] of cells.entries()) {
    const z=c.z+165
    road(city,'local','街坊内部支路',12,[{x:c.x,z},{x:c.x+300,z}])
    for(const side of [-1,1]) for(let i=0;i<4;i++) {
      const id=index>=6 ? (i===0?'factory':i===1?'wh':'cold') : index>=4 ? (i%2?'office-a':'mixed') : (i%2?'res-mid':'retail')
      const p:Place={id:uid(id),catalogId:id,name:`内街${index+1}-${side}-${i+1}`,x:c.x+48+i*68,z:0,length:58,width:60,height:id==='office-a'?48:id==='mixed'?32:id==='res-mid'?15:id==='cold'||id==='wh'?24:12,rot:side===1?180:0}
      // Deep perimeter blocks fill the core while retaining a 3 m road setback.
      // Smaller fallback lots preserve access beside existing large footprints.
      for (const depth of [60,44,26]) {
        p.width=depth
        p.z=z+side*(9+depth/2)
        if(!fits(p,c)) continue
        c.objects.push(p); city.objects.push(p)
        break
      }
    }
  }
  block(city,'park-major','星湾中央公园',1950,2393,440,242,14)
  for(const p of city.objects) {const zone=getItem(p.catalogId).flags.expectZone;if(zone) cover(city,zone,'街坊地块',[p],1)}
}
