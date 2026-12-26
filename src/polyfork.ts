import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { City, Pt } from './types'

/** 本地托管的 Polyfork 点缀（米制 GLB）。许可见 https://polyfork.dev/licensing */
export const POLYFORK_ASSETS = {
  tree: '/polyfork/street-tree-0d33f3.glb',
  billboard: '/polyfork/rooftop-billboard-48a23e.glb',
} as const



export type PolyforkTemplates = {
  tree: THREE.Object3D
  billboard: THREE.Object3D
}

let loading: Promise<PolyforkTemplates> | null = null
let cache: PolyforkTemplates | null = null

function markShared(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (mesh.isMesh) {
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.userData.polyforkShared = true
    }
  })
}

function prepareTemplate(scene: THREE.Object3D): THREE.Object3D {
  const root = scene.clone(true)
  markShared(root)
  root.updateMatrixWorld(true)
  return root
}

export function loadPolyforkTemplates(): Promise<PolyforkTemplates> {
  if (cache) return Promise.resolve(cache)
  if (loading) return loading
  const loader = new GLTFLoader()
  loading = Promise.all([
    loader.loadAsync(POLYFORK_ASSETS.tree),
    loader.loadAsync(POLYFORK_ASSETS.billboard),
  ]).then(([treeGltf, billGltf]) => {
    cache = {
      tree: prepareTemplate(treeGltf.scene),
      billboard: prepareTemplate(billGltf.scene),
    }
    return cache
  })
  return loading
}

function cloneProp(template: THREE.Object3D): THREE.Object3D {
  const node = template.clone(true)
  markShared(node)
  node.userData.polyforkAccent = true
  return node
}

function pathLength(pts: Pt[]): number {
  let n = 0
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)
  return n
}

function pointAlong(pts: Pt[], t: number): Pt {
  const total = pathLength(pts)
  let left = t * total
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)
    if (left <= seg || i === pts.length - 1) {
      const k = seg === 0 ? 0 : left / seg
      return {
        x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k,
        z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k,
      }
    }
    left -= seg
  }
  return pts[pts.length - 1]
}

/** 星湾大道两侧少量行道树；指定高层屋顶广告牌。不替换参数化树与楼体。 */
export function addPolyforkAccents(parent: THREE.Object3D, city: City, templates: PolyforkTemplates): void {
  const avenue = city.roads.find((r) => r.name === '星湾大道')
  if (avenue && avenue.points.length >= 2) {
    const length = pathLength(avenue.points)
    const slots = Math.min(7, Math.max(4, Math.floor(length / 95)))
    for (let i = 1; i < slots; i++) {
      const t = i / slots
      const p = pointAlong(avenue.points, t)
      const q = pointAlong(avenue.points, Math.min(0.998, t + 0.012))
      const dx = q.x - p.x
      const dz = q.z - p.z
      const len = Math.hypot(dx, dz) || 1
      const nx = -dz / len
      const nz = dx / len
      const heading = Math.atan2(dx, dz)
      for (const side of [1, -1] as const) {
        if ((i + (side === 1 ? 0 : 1)) % 2 === 0) continue
        const tree = cloneProp(templates.tree)
        const scale = 0.92 + ((i * 3 + side) % 5) * 0.06
        tree.scale.setScalar(scale)
        tree.rotation.y = heading + side * 0.15 + i * 0.35
        tree.position.set(
          p.x + nx * side * (avenue.width / 2 + 1.6),
          0,
          p.z + nz * side * (avenue.width / 2 + 1.6),
        )
        parent.add(tree)
      }
    }
  }

  // Rooftop billboards removed: keep a clean office skyline.
}
