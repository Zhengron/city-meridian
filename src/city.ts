import { polylineDistance } from './geom'
import type { City, Terrain } from './types'

export const CELL = 16
export const WORLD_W = 8000
export const WORLD_D = 6000
export const LAND = 0
export const OCEAN = 1
export const RIVER = 2
export const SHORE = 3

let seq = 1

export function uid(prefix: string): string {
  seq += 1
  return `${prefix}-${seq.toString(36)}`
}

export function makeCity(cols = WORLD_W / CELL, rows = WORLD_D / CELL): City {
  const cells = new Array<number>(cols * rows).fill(LAND)
  const depth = rows * CELL
  const oceanBand = Math.min(1200, depth * 0.22)
  const oceanAt = depth - oceanBand
  for (let r = 0; r < rows; r++) {
    const z = r * CELL + CELL / 2
    const kind = z >= oceanAt ? OCEAN : z >= oceanAt - 96 ? SHORE : LAND
    if (kind === LAND) continue
    for (let c = 0; c < cols; c++) cells[r * cols + c] = kind
  }
  return {
    schema: 1,
    name: '未名滨海',
    clockMin: 9 * 60 + 30,
    terrain: { cols, rows, cell: CELL, cells },
    objects: [],
    roads: [],
    rivers: [],
    zones: [],
  }
}

export function terrainIndex(terrain: Terrain, x: number, z: number): number {
  const c = Math.floor(x / terrain.cell)
  const r = Math.floor(z / terrain.cell)
  if (c < 0 || r < 0 || c >= terrain.cols || r >= terrain.rows) return -1
  return r * terrain.cols + c
}

export function sampleBaked(terrain: Terrain, baked: Uint8Array, x: number, z: number): number {
  const i = terrainIndex(terrain, x, z)
  if (i < 0) {
    const depth = terrain.rows * terrain.cell
    const oceanBand = Math.min(1200, depth * 0.22)
    return z >= depth - oceanBand ? OCEAN : LAND
  }
  return baked[i]
}

export function bake(city: City): Uint8Array {
  const { cols, rows, cell, cells } = city.terrain
  const out = Uint8Array.from(cells)
  for (const river of city.rivers) {
    if (river.points.length < 2) continue
    const half = river.width / 2
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const p of river.points) {
      minX = Math.min(minX, p.x - half)
      maxX = Math.max(maxX, p.x + half)
      minZ = Math.min(minZ, p.z - half)
      maxZ = Math.max(maxZ, p.z + half)
    }
    const c0 = Math.max(0, Math.floor(minX / cell))
    const c1 = Math.min(cols - 1, Math.floor(maxX / cell))
    const r0 = Math.max(0, Math.floor(minZ / cell))
    const r1 = Math.min(rows - 1, Math.floor(maxZ / cell))
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * cols + c
        if (out[i] === OCEAN) continue
        const x = c * cell + cell / 2
        const z = r * cell + cell / 2
        if (polylineDistance({ x, z }, river.points).dist <= half) out[i] = RIVER
      }
    }
  }
  return out
}

export function paintTerrain(city: City, x: number, z: number, radius: number, value: number): void {
  const { cols, rows, cell, cells } = city.terrain
  const rCell = Math.max(cell, radius)
  const c0 = Math.max(0, Math.floor((x - rCell) / cell))
  const c1 = Math.min(cols - 1, Math.floor((x + rCell) / cell))
  const r0 = Math.max(0, Math.floor((z - rCell) / cell))
  const r1 = Math.min(rows - 1, Math.floor((z + rCell) / cell))
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const cx = c * cell + cell / 2
      const cz = r * cell + cell / 2
      if (Math.hypot(cx - x, cz - z) <= rCell) cells[r * cols + c] = value
    }
  }
}

export function cloneCity(city: City): City {
  return structuredClone(city)
}
