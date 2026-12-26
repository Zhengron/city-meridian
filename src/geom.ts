import type { Place, Poly, Pt, Size } from './types'

export function clamp(n: number, a: number, b: number): number {
  if (!Number.isFinite(n)) return a
  return Math.max(a, Math.min(b, n))
}

export function nice(n: number): number {
  return Math.max(1, Math.round(n / 2) * 2)
}

export function toLocal(p: Place, x: number, z: number): Pt {
  const dx = x - p.x
  const dz = z - p.z
  const r = (-p.rot * Math.PI) / 180
  const c = Math.cos(r)
  const s = Math.sin(r)
  return { x: dx * c - dz * s, z: dx * s + dz * c }
}

export function toWorld(p: Place, x: number, z: number): Pt {
  const r = (p.rot * Math.PI) / 180
  const c = Math.cos(r)
  const s = Math.sin(r)
  return { x: p.x + x * c - z * s, z: p.z + x * s + z * c }
}

export function contains(p: Place, x: number, z: number): boolean {
  const l = toLocal(p, x, z)
  return Math.abs(l.x) <= p.length / 2 + 0.01 && Math.abs(l.z) <= p.width / 2 + 0.01
}

export function corners(p: Place): Pt[] {
  const hx = p.length / 2
  const hz = p.width / 2
  return [
    toWorld(p, -hx, -hz),
    toWorld(p, hx, -hz),
    toWorld(p, hx, hz),
    toWorld(p, -hx, hz),
  ]
}

export function perimeter(p: Place, samples = 8): Pt[] {
  const hx = p.length / 2
  const hz = p.width / 2
  const edges: [number, number, number, number][] = [
    [-hx, -hz, hx, -hz],
    [hx, -hz, hx, hz],
    [hx, hz, -hx, hz],
    [-hx, hz, -hx, -hz],
  ]
  const per = Math.max(1, Math.floor(samples / 4))
  const pts: Pt[] = []
  for (const [x1, z1, x2, z2] of edges) {
    for (let i = 0; i < per; i++) {
      const t = i / per
      pts.push(toWorld(p, x1 + (x2 - x1) * t, z1 + (z2 - z1) * t))
    }
  }
  return pts
}

export function pointSegmentDistance(p: Pt, a: Pt, b: Pt): { dist: number; point: Pt } {
  const abx = b.x - a.x
  const abz = b.z - a.z
  const len2 = abx * abx + abz * abz
  if (len2 < 1e-8) {
    const dx = p.x - a.x
    const dz = p.z - a.z
    return { dist: Math.hypot(dx, dz), point: { x: a.x, z: a.z } }
  }
  let t = ((p.x - a.x) * abx + (p.z - a.z) * abz) / len2
  t = clamp(t, 0, 1)
  const point = { x: a.x + abx * t, z: a.z + abz * t }
  return { dist: Math.hypot(p.x - point.x, p.z - point.z), point }
}

export function polylineDistance(p: Pt, pts: Pt[]): { dist: number; point: Pt } {
  let best = { dist: Infinity, point: pts[0] ?? p }
  for (let i = 1; i < pts.length; i++) {
    const hit = pointSegmentDistance(p, pts[i - 1], pts[i])
    if (hit.dist < best.dist) best = hit
  }
  return best
}

export function polylineLength(pts: Pt[]): number {
  let n = 0
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)
  return n
}

export function segmentDistance(a: Pt, b: Pt, c: Pt, d: Pt): { dist: number; p: Pt; q: Pt } {
  const u = { x: b.x - a.x, z: b.z - a.z }
  const v = { x: d.x - c.x, z: d.z - c.z }
  const w = { x: a.x - c.x, z: a.z - c.z }
  const uu = u.x * u.x + u.z * u.z
  const vv = v.x * v.x + v.z * v.z
  const uv = u.x * v.x + u.z * v.z
  const uw = u.x * w.x + u.z * w.z
  const vw = v.x * w.x + v.z * w.z
  const denom = uu * vv - uv * uv
  let s = denom < 1e-8 ? 0 : clamp((uv * vw - vv * uw) / denom, 0, 1)
  let t = vv < 1e-8 ? 0 : clamp((uv * s + vw) / vv, 0, 1)
  if (uu > 1e-8) s = clamp((uv * t - uw) / uu, 0, 1)
  const p = { x: a.x + u.x * s, z: a.z + u.z * s }
  const q = { x: c.x + v.x * t, z: c.z + v.z * t }
  return { dist: Math.hypot(p.x - q.x, p.z - q.z), p, q }
}

export function obbDistance(a: Place, b: Place): { dist: number; p: Pt; q: Pt } {
  const ca = corners(a)
  const cb = corners(b)
  for (const p of ca) if (contains(b, p.x, p.z)) return { dist: 0, p, q: p }
  for (const q of cb) if (contains(a, q.x, q.z)) return { dist: 0, q, p: q }
  let best = { dist: Infinity, p: { x: a.x, z: a.z }, q: { x: b.x, z: b.z } }
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const hit = segmentDistance(ca[i], ca[(i + 1) % 4], cb[j], cb[(j + 1) % 4])
      if (hit.dist < best.dist) best = hit
    }
  }
  return best
}

export function scalePolyline(poly: Poly, newLength: number): void {
  const cur = polylineLength(poly.points)
  if (cur < 1 || poly.points.length === 0) return
  const next = clamp(newLength, 8, 200000)
  let cx = 0
  let cz = 0
  for (const p of poly.points) {
    cx += p.x
    cz += p.z
  }
  cx /= poly.points.length
  cz /= poly.points.length
  const s = next / cur
  poly.points = poly.points.map((p) => ({ x: cx + (p.x - cx) * s, z: cz + (p.z - cz) * s }))
}

export function cloneSize(s: Size): Size {
  return { length: s.length, width: s.width, height: s.height }
}
