import { MinHeap } from './min-heap'
import { getItem, measure } from './catalog'
import { bake, OCEAN, RIVER, sampleBaked } from './city'
import { contains, obbDistance, perimeter, polylineDistance } from './geom'
import type {
  BuildingReport,
  City,
  Kpis,
  Link,
  Place,
  Poly,
  Pt,
  SimResult,
  ZoneReport,
} from './types'

const OPEN_GAP = 8
const NODE_REACH = 48
const VEHICLE_ACCESS = new Set(['local', 'collector', 'arterial', 'waterfront', 'bridge'])
const ELEVATED = new Set(['elevated', 'sea-approach'])
const SURFACE = new Set(['local', 'collector', 'arterial', 'waterfront', 'bridge'])
const PREFER = new Set(['office-a', 'hq', 'lab', 'pilot'])

interface Node {
  x: number
  z: number
  road: string
  kind: string
}
interface Adj {
  to: number
  minutes: number
  meters: number
}
interface Graph {
  nodes: Node[]
  adj: Adj[][]
}

interface Work {
  place: Place
  open: boolean
  nodeV: number
  nodeP: number
  residents: number
  effectiveResidents: number
  jobs: number
  retail: number
  freight: number
  seats: number
  clinic: number
  leisure: number
  output: number
  throughput: number
  sea: number
  floors: number
  alerts: string[]
  zoneId: string | null
  zoneName: string
  generalCap: number
  coldCap: number
}

export function simulate(city: City): SimResult {
  const baked = bake(city)
  const vehicle = buildGraph(city, baked, 'vehicle')
  const ped = buildGraph(city, baked, 'ped')
  const works = city.objects.map((place) => evaluatePlace(city, baked, place, vehicle, ped))

  for (const w of works) {
    if (!w.open || !getItem(w.place.catalogId).flags.factory) continue
    const powered = works.some((s) => {
      if (!s.open || !getItem(s.place.catalogId).flags.power) return false
      if (w.zoneId && s.zoneId === w.zoneId) return true
      return Math.hypot(w.place.x - s.place.x, w.place.z - s.place.z) <= 300
    })
    if (!powered) {
      w.output *= 0.5
      w.alerts.push('园区缺电')
    }
    let boost = 0
    for (const s of works) {
      if (s === w || !s.open) continue
      const rd = getItem(s.place.catalogId).flags.rd ?? 0
      if (rd <= 0) continue
      if (Math.hypot(w.place.x - s.place.x, w.place.z - s.place.z) <= 200) boost += rd
    }
    w.output *= 1 + Math.min(0.15, boost)
  }

  const dispatchZones = new Set(
    works.filter((w) => w.open && getItem(w.place.catalogId).flags.dispatch && w.zoneId).map((w) => w.zoneId),
  )
  for (const w of works) {
    if (!w.open) continue
    const flags = getItem(w.place.catalogId).flags
    if (flags.hub && distToKind(w.place, city.roads, 'ramp') > 250) {
      w.throughput *= 0.6
      w.alerts.push('分拨缺少匝道')
    }
    if (flags.yard) {
      const berth = nearestPlace(w.place, works.filter((s) => s.open && getItem(s.place.catalogId).flags.berth))
      if (berth > 300) {
        w.throughput *= 0.5
        w.alerts.push('堆场缺少泊位')
      }
    }
    if (flags.logistics && w.zoneId && dispatchZones.has(w.zoneId)) w.throughput *= 1.1
    if (flags.cold) w.coldCap = w.throughput
    else if (flags.logistics) w.generalCap = w.throughput
  }

  applyNoiseAndBuffer(city, works)
  const links: Link[] = []
  const commute = matchPeople(works, vehicle, links)
  const residents = works.reduce((s, w) => s + w.effectiveResidents, 0)
  const shop = matchService(works, ped, links, 'shop', 12, (w) => {
    const officeTrips = residents > 0 ? (commute.matchedJobs * 0.35 * w.effectiveResidents) / residents : 0
    return w.effectiveResidents * 0.32 + officeTrips
  }, (w) => w.retail)
  const school = matchService(works, ped, links, 'school', 12, (w) => w.effectiveResidents * 0.07, (w) => w.seats)
  const clinic = matchService(works, ped, links, 'clinic', 15, (w) => w.effectiveResidents * 0.012, (w) => w.clinic)
  const leisure = matchService(works, ped, links, 'leisure', 8, (w) => w.effectiveResidents * (w.alerts.includes('交通噪声') ? 0.22 * 1.15 : 0.22), (w) => w.leisure)
  const freight = matchFreight(works, vehicle, links)
  coverFire(works, vehicle)

  const inbound = new Map<string, Link[]>()
  const outbound = new Map<string, Link[]>()
  for (const link of links) {
    const from = outbound.get(link.from) ?? []
    from.push(link)
    outbound.set(link.from, from)
    const to = inbound.get(link.to) ?? []
    to.push(link)
    inbound.set(link.to, to)
  }

  const buildings: Record<string, BuildingReport> = {}
  for (const w of works) {
    const out = (outbound.get(w.place.id) ?? []).sort((a, b) => b.amount - a.amount).slice(0, 3)
    const inn = (inbound.get(w.place.id) ?? []).sort((a, b) => b.amount - a.amount).slice(0, 3)
    buildings[w.place.id] = {
      id: w.place.id,
      open: w.open,
      floors: w.floors,
      residents: w.residents,
      effectiveResidents: w.effectiveResidents,
      jobs: w.jobs,
      retail: w.retail,
      freight: w.freight,
      seats: w.seats,
      clinic: w.clinic,
      leisure: w.leisure,
      output: w.output,
      throughput: w.throughput,
      sea: w.sea,
      alerts: w.alerts,
      zoneId: w.zoneId,
      zoneName: w.zoneName,
      outbound: out,
      inbound: inn,
    }
  }

  const zones: Record<string, ZoneReport> = {}
  for (const zone of city.zones) {
    const inside = works.filter((w) => contains(zone, w.place.x, w.place.z))
    const expressMin = expressMinutes(zone, vehicle, city)
    zones[zone.id] = {
      id: zone.id,
      name: zone.name,
      catalogId: zone.catalogId,
      area: zone.length * zone.width,
      residents: inside.reduce((s, w) => s + w.effectiveResidents, 0),
      jobs: inside.reduce((s, w) => s + w.jobs, 0),
      output: inside.reduce((s, w) => s + w.output, 0),
      throughput: inside.reduce((s, w) => s + w.throughput, 0),
      expressMin,
      alerts: inside.reduce((s, w) => s + w.alerts.length, 0),
    }
  }

  const population = works.reduce((s, w) => s + w.effectiveResidents, 0)
  const alerts = works.reduce((s, w) => s + w.alerts.length, 0)
  const kpis: Kpis = {
    population,
    jobDemand: commute.demand,
    jobMatched: commute.matched,
    jobFill: ratio(commute.matched, commute.demand),
    shopFill: ratio(shop.matched, shop.demand),
    schoolFill: ratio(school.matched, school.demand),
    clinicFill: ratio(clinic.matched, clinic.demand),
    leisureFill: ratio(leisure.matched, leisure.demand),
    output: freight.output,
    shipped: freight.shipped,
    shipFill: ratio(freight.shipped, freight.output),
    freightNeed: freight.need,
    delivered: freight.delivered,
    deliverFill: ratio(freight.delivered, freight.need),
    sea: freight.sea,
    longCommute: commute.demand > 0 ? commute.long / commute.demand : 0,
    alerts,
  }
  return { buildings, zones, links, kpis }
}

function ratio(part: number, total: number): number {
  if (total <= 0.0001) return 1
  return part / total
}

function evaluatePlace(city: City, baked: Uint8Array, place: Place, vehicle: Graph, ped: Graph): Work {
  const item = getItem(place.catalogId)
  const built = measure(place.catalogId, place)
  const zone = zoneAt(city, place.x, place.z)
  const alerts: string[] = []
  let open = false
  if (item.flags.access === 'sea') {
    open = touches(city, baked, place, OCEAN)
    if (!open) alerts.push('未靠海')
  } else if (item.flags.waterPark) {
    const wet = touches(city, baked, place, OCEAN) || touches(city, baked, place, RIVER)
    const gap = Math.min(
      corridorGap(place, city.roads, (r) => VEHICLE_ACCESS.has(r.catalogId)),
      corridorGap(place, city.roads, (r) => r.catalogId === 'walk'),
    )
    open = wet && gap <= OPEN_GAP
    if (!wet) alerts.push('滨水公园未贴水')
    if (gap > OPEN_GAP) alerts.push('未开口')
  } else if (item.flags.access === 'none') {
    open = false
  } else {
    const vehicleOk = item.flags.access === 'vehicle' || item.flags.access === 'either'
    const walkOk = item.flags.access === 'either'
    const gapV = vehicleOk ? corridorGap(place, city.roads, (r) => VEHICLE_ACCESS.has(r.catalogId)) : Infinity
    const gapW = walkOk ? corridorGap(place, city.roads, (r) => r.catalogId === 'walk') : Infinity
    open = Math.min(gapV, gapW) <= OPEN_GAP
    if (!open) alerts.push('未开口')
  }
  if (zone && item.flags.expectZone && zone.catalogId !== item.flags.expectZone) alerts.push('用途混杂')
  const zero = !open
  return {
    place,
    open,
    nodeV: nearestNode(place, vehicle),
    nodeP: nearestNode(place, ped),
    residents: zero ? 0 : built.residents,
    effectiveResidents: zero ? 0 : built.residents,
    jobs: zero ? 0 : built.jobs,
    retail: zero ? 0 : built.retail,
    freight: zero ? 0 : built.freight,
    seats: zero ? 0 : built.seats,
    clinic: zero ? 0 : built.clinic,
    leisure: zero ? 0 : built.leisure,
    output: zero ? 0 : built.output,
    throughput: zero ? 0 : built.throughput,
    sea: zero ? 0 : built.sea,
    floors: built.floors,
    alerts,
    zoneId: zone?.id ?? null,
    zoneName: zone ? `${zone.name}` : '未划范围',
    generalCap: 0,
    coldCap: 0,
  }
}

function applyNoiseAndBuffer(city: City, works: Work[]): void {
  const homes = works.filter((w) => getItem(w.place.catalogId).flags.home)
  const plants = works.filter((w) => getItem(w.place.catalogId).flags.noise)
  const buffers = works.filter((w) => getItem(w.place.catalogId).flags.buffer)
  for (const home of homes) {
    for (const plant of plants) {
      const hit = obbDistance(home.place, plant.place)
      if (hit.dist > 128) continue
      if (!buffered(hit.p, hit.q, buffers)) {
        home.alerts.push('工居干扰')
        plant.alerts.push('工居干扰')
      }
    }
  }
  for (const w of works) {
    let cap = 1
    if (w.alerts.includes('工居干扰')) cap = Math.min(cap, 0.85)
    if (getItem(w.place.catalogId).flags.home && nearExpress(w.place, city.roads)) {
      const touched = buffers.some((b) => obbDistance(w.place, b.place).dist <= 2)
      if (!touched) {
        w.alerts.push('交通噪声')
        cap = Math.min(cap, 0.9)
      }
    }
    w.effectiveResidents = w.residents * cap
  }
}

function nearExpress(place: Place, roads: Poly[]): boolean {
  for (const road of roads) {
    if (road.catalogId !== 'express' && road.catalogId !== 'elevated') continue
    if (road.points.length < 2) continue
    for (const p of perimeter(place, 8)) {
      if (polylineDistance(p, road.points).dist < road.width / 2 + 48) return true
    }
  }
  return false
}

function buffered(a: Pt, b: Pt, buffers: Work[]): boolean {
  const dist = Math.hypot(b.x - a.x, b.z - a.z)
  if (dist < 8) return false
  const steps = Math.floor(dist / 8)
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
    if (!buffers.some((buffer) => contains(buffer.place, p.x, p.z))) return false
  }
  return steps > 1
}

function matchPeople(works: Work[], graph: Graph, links: Link[]): { demand: number; matched: number; long: number; matchedJobs: number } {
  const supplies = works
    .filter((w) => w.jobs > 0 && w.nodeV >= 0)
    .map((w) => ({ id: w.place.id, catalogId: w.place.catalogId, node: w.nodeV, remain: w.jobs }))
  let demand = 0
  let matched = 0
  let long = 0
  const cache = new Map<number, Float64Array>()
  for (const home of works) {
    if (!getItem(home.place.catalogId).flags.home || home.effectiveResidents <= 0 || home.nodeV < 0) {
      if (getItem(home.place.catalogId).flags.home) demand += home.effectiveResidents * 0.46
      continue
    }
    const need = home.effectiveResidents * 0.46
    demand += need
    const dist = cached(graph, cache, home.nodeV)
    const talent = !!getItem(home.place.catalogId).flags.talent
    const ordered = supplies.slice().sort((a, b) => {
      const pa = talent && PREFER.has(a.catalogId) ? 0 : 1
      const pb = talent && PREFER.has(b.catalogId) ? 0 : 1
      if (pa !== pb) return pa - pb
      const ta = Number.isFinite(dist[a.node]) ? dist[a.node] : 1e12
      const tb = Number.isFinite(dist[b.node]) ? dist[b.node] : 1e12
      return ta - tb
    })
    let left = need
    for (const supply of ordered) {
      const minutes = dist[supply.node]
      if (!Number.isFinite(minutes) || supply.remain <= 0) continue
      const take = Math.min(left, supply.remain)
      if (take <= 0) continue
      supply.remain -= take
      left -= take
      matched += take
      if (minutes > 15) long += take
      links.push({ from: home.place.id, to: supply.id, kind: 'commute', amount: take, minutes })
      if (left <= 0.001) break
    }
  }
  return { demand, matched, long, matchedJobs: matched }
}

function matchService(
  works: Work[],
  graph: Graph,
  links: Link[],
  kind: Link['kind'],
  maxMin: number,
  demandOf: (w: Work) => number,
  supplyOf: (w: Work) => number,
): { demand: number; matched: number } {
  const supplies = works
    .filter((w) => supplyOf(w) > 0 && w.nodeP >= 0)
    .map((w) => ({ id: w.place.id, node: w.nodeP, remain: supplyOf(w) }))
  let demand = 0
  let matched = 0
  const cache = new Map<number, Float64Array>()
  for (const home of works) {
    const need = getItem(home.place.catalogId).flags.home ? demandOf(home) : 0
    if (need <= 0) continue
    demand += need
    if (home.nodeP < 0) continue
    const dist = cached(graph, cache, home.nodeP)
    const ordered = supplies.slice().sort((a, b) => dist[a.node] - dist[b.node])
    let left = need
    for (const supply of ordered) {
      const minutes = dist[supply.node]
      if (!Number.isFinite(minutes) || minutes > maxMin || supply.remain <= 0) continue
      const take = Math.min(left, supply.remain)
      supply.remain -= take
      left -= take
      matched += take
      links.push({ from: home.place.id, to: supply.id, kind, amount: take, minutes })
      if (left <= 0.001) break
    }
  }
  return { demand, matched }
}

function matchFreight(works: Work[], graph: Graph, links: Link[]): { output: number; shipped: number; need: number; delivered: number; sea: number } {
  const plants = works.filter((w) => w.output > 0)
  const general = works.filter((w) => w.generalCap > 0 && w.nodeV >= 0).map((w) => ({ w, remain: w.generalCap }))
  const colds = works.filter((w) => w.coldCap > 0 && w.nodeV >= 0).map((w) => ({ w, remain: w.coldCap }))
  const output = plants.reduce((s, w) => s + w.output, 0)
  let shipped = 0
  const cache = new Map<number, Float64Array>()
  for (const plant of plants) {
    if (plant.nodeV < 0) {
      plant.alerts.push('产成品积压')
      continue
    }
    const dist = cached(graph, cache, plant.nodeV)
    const ordered = general.slice().sort((a, b) => dist[a.w.nodeV] - dist[b.w.nodeV])
    let left = plant.output
    for (const wh of ordered) {
      const minutes = dist[wh.w.nodeV]
      if (!Number.isFinite(minutes) || minutes > 25 || wh.remain <= 0) continue
      const take = Math.min(left, wh.remain)
      wh.remain -= take
      left -= take
      shipped += take
      links.push({ from: plant.place.id, to: wh.w.place.id, kind: 'ship', amount: take, minutes })
      if (left <= 0.001) break
    }
    if (left > 1) plant.alerts.push('产成品积压')
  }
  const need = works.reduce((s, w) => s + w.freight, 0)
  const coldLeft = colds.reduce((s, c) => s + c.remain, 0)
  const deliveredCold = Math.min(need, coldLeft)
  const deliveredGeneral = Math.min(Math.max(0, need - deliveredCold), shipped)
  const delivered = deliveredCold + deliveredGeneral
  const shop = works.find((w) => w.freight > 0 && w.nodeP >= 0)
  const from = colds[0]?.w ?? general[0]?.w
  if (delivered > 0 && shop && from) {
    links.push({ from: from.place.id, to: shop.place.id, kind: 'deliver', amount: delivered, minutes: 0 })
  }
  const goodsLeft = Math.max(0, shipped - deliveredGeneral)
  let sea = 0
  const seaCap = works.reduce((s, w) => s + w.sea, 0)
  if (goodsLeft > 0 && seaCap > 0 && seaReachable(works, graph)) {
    sea = Math.min(goodsLeft, seaCap)
    const berth = works.find((w) => w.sea > 0 && w.open)
    if (berth && from) links.push({ from: from.place.id, to: berth.place.id, kind: 'sea', amount: sea, minutes: 0 })
  }
  return { output, shipped, need, delivered, sea }
}

function seaReachable(works: Work[], graph: Graph): boolean {
  const sources = works.filter((w) => (w.generalCap > 0 || w.coldCap > 0) && w.nodeV >= 0)
  const berths = works.filter((w) => w.sea > 0 && w.nodeV >= 0)
  if (sources.length === 0 || berths.length === 0) return false
  const cache = new Map<number, Float64Array>()
  for (const source of sources) {
    const dist = cached(graph, cache, source.nodeV)
    if (berths.some((b) => dist[b.nodeV] <= 20)) return true
  }
  return false
}

function coverFire(works: Work[], graph: Graph): void {
  const stations = works.filter((w) => w.open && getItem(w.place.catalogId).flags.fire && w.nodeV >= 0)
  const cache = new Map<number, Float64Array>()
  for (const w of works) {
    if (!w.open || w.nodeV < 0) continue
    if (!getItem(w.place.catalogId).flags.home && !getItem(w.place.catalogId).flags.factory) continue
    const covered = stations.some((station) => cached(graph, cache, station.nodeV, 'meters')[w.nodeV] <= 400)
    if (!covered) w.alerts.push('消防未覆盖')
  }
}

function expressMinutes(zone: Place, graph: Graph, city: City): number | null {
  const node = nearestNode(zone, graph)
  if (node < 0) return null
  const dist = shortest(graph, node, 'minutes')
  let best = Infinity
  graph.nodes.forEach((n, i) => {
    if (n.kind === 'express' || n.kind === 'elevated') best = Math.min(best, dist[i])
  })
  void city
  return Number.isFinite(best) ? best : null
}

function zoneAt(city: City, x: number, z: number): Place | null {
  let best: Place | null = null
  let area = Infinity
  for (const zone of city.zones) {
    if (!contains(zone, x, z)) continue
    const next = zone.length * zone.width
    if (next < area) {
      best = zone
      area = next
    }
  }
  return best
}

function touches(city: City, baked: Uint8Array, place: Place, kind: number): boolean {
  for (const p of perimeter(place, 12)) {
    for (const [dx, dz] of [
      [0, 0],
      [16, 0],
      [-16, 0],
      [0, 16],
      [0, -16],
    ] as const) {
      if (sampleBaked(city.terrain, baked, p.x + dx, p.z + dz) === kind) return true
    }
  }
  return false
}

function corridorGap(place: Place, roads: Poly[], pred: (road: Poly) => boolean): number {
  let best = Infinity
  for (const road of roads) {
    if (!pred(road) || road.points.length < 2) continue
    for (const p of perimeter(place, 8)) {
      best = Math.min(best, polylineDistance(p, road.points).dist - road.width / 2)
    }
  }
  return best
}

function distToKind(place: Place, roads: Poly[], kind: string): number {
  let best = Infinity
  for (const road of roads) {
    if (road.catalogId !== kind || road.points.length < 2) continue
    best = Math.min(best, polylineDistance({ x: place.x, z: place.z }, road.points).dist)
  }
  return best
}

function nearestPlace(place: Place, others: Work[]): number {
  let best = Infinity
  for (const other of others) best = Math.min(best, obbDistance(place, other.place).dist)
  return best
}

function nearestNode(place: Place, graph: Graph): number {
  let best = -1
  let dist = NODE_REACH
  const pts = perimeter(place, 8)
  pts.push({ x: place.x, z: place.z })
  graph.nodes.forEach((node, index) => {
    for (const p of pts) {
      const d = Math.hypot(p.x - node.x, p.z - node.z)
      if (d < dist) {
        dist = d
        best = index
      }
    }
  })
  return best
}

function canJoin(a: string, b: string, mode: 'vehicle' | 'ped'): boolean {
  if (a === 'river' || b === 'river') return false
  if (mode === 'vehicle' && (a === 'walk' || b === 'walk')) return false
  if (a === 'bridge' || b === 'bridge') return true
  if (a === b) return true
  if (a === 'ramp' || b === 'ramp') {
    const other = a === 'ramp' ? b : a
    return ['express', 'elevated', 'sea-approach', 'arterial', 'ramp', 'bridge'].includes(other)
  }
  if (a === 'walk' || b === 'walk') {
    const other = a === 'walk' ? b : a
    return mode === 'ped' && SURFACE.has(other)
  }
  if (ELEVATED.has(a) && ELEVATED.has(b)) return true
  if (a === 'express' && b === 'express') return true
  if (SURFACE.has(a) && SURFACE.has(b) && a !== 'walk' && b !== 'walk') return true
  return false
}

function buildGraph(city: City, baked: Uint8Array, mode: 'vehicle' | 'ped'): Graph {
  const nodes: Node[] = []
  const ofRoad: number[][] = []
  for (const road of city.roads) {
    const mine: number[] = []
    if (mode === 'vehicle' && road.catalogId === 'walk') {
      ofRoad.push(mine)
      continue
    }
    for (const p of samples(road.points, 40)) {
      mine.push(nodes.length)
      nodes.push({ x: p.x, z: p.z, road: road.id, kind: road.catalogId })
    }
    ofRoad.push(mine)
  }
  const adj: Adj[][] = nodes.map(() => [])
  const link = (a: number, b: number, meters: number, speed: number) => {
    if (a === b || meters <= 0 || speed <= 0) return
    const minutes = (meters / 1000 / speed) * 60
    adj[a].push({ to: b, minutes, meters })
    adj[b].push({ to: a, minutes, meters })
  }
  city.roads.forEach((road, index) => {
    const mine = ofRoad[index]
    const speed = Math.max(1, getItem(road.catalogId).speed)
    for (let i = 1; i < mine.length; i++) {
      const a = nodes[mine[i - 1]]
      const b = nodes[mine[i]]
      if (blocked(city, baked, road, a, b)) continue
      link(mine[i - 1], mine[i], Math.hypot(a.x - b.x, a.z - b.z), speed)
    }
  })
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (nodes[i].road === nodes[j].road) continue
      if (!canJoin(nodes[i].kind, nodes[j].kind, mode)) continue
      const meters = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z)
      const reach = 8 + 24
      if (meters > reach) continue
      const speed = Math.min(getItem(nodes[i].kind).speed || 30, getItem(nodes[j].kind).speed || 30)
      link(i, j, Math.max(meters, 1), speed)
    }
  }
  return { nodes, adj }
}

function blocked(city: City, baked: Uint8Array, road: Poly, a: Node, b: Node): boolean {
  if (road.catalogId === 'bridge' || ELEVATED.has(road.catalogId)) return false
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  const n = Math.max(1, Math.ceil(len / 16))
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const x = a.x + (b.x - a.x) * t
    const z = a.z + (b.z - a.z) * t
    if (sampleBaked(city.terrain, baked, x, z) === RIVER) return true
  }
  return false
}

function samples(points: Pt[], step: number): Pt[] {
  if (points.length === 0) return []
  const out: Pt[] = [{ ...points[0] }]
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.round(len / step))
    for (let k = 1; k <= n; k++) {
      const t = k / n
      const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
      const prev = out[out.length - 1]
      if (Math.hypot(p.x - prev.x, p.z - prev.z) > 0.5) out.push(p)
    }
  }
  return out
}

function cached(graph: Graph, cache: Map<number, Float64Array>, start: number, mode: 'minutes' | 'meters' = 'minutes'): Float64Array {
  const key = mode === 'minutes' ? start : start + graph.nodes.length + 1
  const hit = cache.get(key)
  if (hit) return hit
  const dist = shortest(graph, start, mode)
  cache.set(key, dist)
  return dist
}

function shortest(graph: Graph, start: number, mode: 'minutes' | 'meters'): Float64Array {
  const dist = new Float64Array(graph.nodes.length).fill(Infinity)
  if (start < 0 || start >= graph.nodes.length) return dist
  dist[start] = 0
  const heap = new MinHeap()
  heap.push({ i: start, d: 0 })
  while (heap.length) {
    const cur = heap.pop()!
    if (cur.d !== dist[cur.i]) continue
    for (const edge of graph.adj[cur.i]) {
      const w = mode === 'minutes' ? edge.minutes : edge.meters
      const next = cur.d + w
      if (next < dist[edge.to]) {
        dist[edge.to] = next
        heap.push({ i: edge.to, d: next })
      }
    }
  }
  return dist
}

