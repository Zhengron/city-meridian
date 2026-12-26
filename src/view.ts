import { districtPlan, paintDistrict } from './district'
import { paintFacadeAtlas, paintFacadeRoughness, mapFacadeUvs, bakeCanopyTint } from './city-appearance'
import { EnvironmentCache, buildHorizonBackdrop, createApronTexture, createSkyMaterial, createWaterMaterial, skyPalette } from './environment'
import { PlantCache } from './plant-cache'
import { SelectionMask } from './selection-mask'
import { detailVisible } from './render-lod'
import { TrafficBatch } from './traffic-batch'
import { grassPixels } from './landscape'
import { findPickRange } from './picking'
import { plantRandom, parkPaths } from './planting'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { getItem } from './catalog'
import { buildingFloors } from './floors'
import { bake, OCEAN, RIVER, SHORE, WORLD_D, WORLD_W } from './city'
import { addPolyforkAccents, loadPolyforkTemplates, type PolyforkTemplates } from './polyfork'
import type { City, Place, Poly, Pt, SimResult } from './types'

const KIND_COLOR: Record<string, number> = {
  commute: 0xd6b25e,
  shop: 0xd7e07a,
  school: 0x8fd0c6,
  clinic: 0xe07a5f,
  leisure: 0x7dcea0,
  ship: 0xc48b6a,
  deliver: 0xe6c7a1,
  sea: 0x7eb6d6,
}

export type WeatherId = 'sunny' | 'cloudy' | 'overcast' | 'rain' | 'fog' | 'night'

export const WEATHERS: { id: WeatherId; label: string; blurb: string }[] = [
  { id: 'sunny', label: '晴', blurb: '晴 22°C · 东南风' },
  { id: 'cloudy', label: '多云', blurb: '多云 18°C · 东南风' },
  { id: 'overcast', label: '阴', blurb: '阴 16°C · 东风' },
  { id: 'rain', label: '雨', blurb: '小雨 14°C · 东风' },
  { id: 'fog', label: '雾', blurb: '雾 12°C · 微风' },
  { id: 'night', label: '夜', blurb: '夜 9°C · 晴' },
]

export interface ViewOptions {
  selected: string | null
  /** 选中建筑时要剖到的层，从 1 计。空则整栋。 */
  floor: number | null
  grid: boolean
  links: boolean
  draft: Pt[] | null
  draftWidth: number
  draftElevated: boolean
}

export class CityView {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly persp: THREE.PerspectiveCamera
  readonly ortho: THREE.OrthographicCamera
  readonly controls: OrbitControls
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera
  private root = new THREE.Group()
  private sun: THREE.DirectionalLight
  private hemi: THREE.HemisphereLight
  private grid: THREE.GridHelper
  private water: THREE.Mesh
  private waterMat: THREE.ShaderMaterial
  private shared = new Map<string, THREE.Material>()
  private clock = new THREE.Clock()
  private vehicles: { mesh: THREE.Object3D; pts: Pt[]; t: number; speed: number; y: number; side: number }[] = []
  private plantCache = new PlantCache()
  private treeTemplates = new Map<string, THREE.Group>()
  private selectionMask = new SelectionMask()
  private selectionOverlay: THREE.Object3D | null = null
  private selectionCompatible = true
  private trafficBatch: TrafficBatch | null = null
  private projection: 'persp' | 'ortho' = 'persp'
  private weather: WeatherId = 'sunny'
  private fogNear = 280
  private fogFar = 2100
  private sky: THREE.Mesh
  private rain: THREE.LineSegments
  private rainPhase = 0
  private shadowAt = 0
  private shadowTarget = new THREE.Vector3(Infinity, Infinity, Infinity)
  private polyfork: PolyforkTemplates | null = null
  private polyforkCity: City | null = null
  private envCache: EnvironmentCache | null = null
  private backdrop: THREE.Group | null = null
  private backdropMat: THREE.MeshStandardMaterial | null = null
  private sunDir = new THREE.Vector3(0.62, 0.56, 0.55).normalize()
  syncTimings = {terrain:0, roads:0, buildings:0, batch:0, total:0}
  lastSelectionMs = 0
  focal = 24

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25))
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.shadowMap.needsUpdate = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.06
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.envCache = new EnvironmentCache(this.renderer)
    this.scene.background = new THREE.Color(0xc9dff0)
    this.scene.fog = new THREE.Fog(0xc9dff0, 280, 2100)
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), createSkyMaterial())
    this.sky.scale.setScalar(24000)
    this.sky.raycast = () => {}
    this.scene.add(this.sky)
    this.rain = makeRain()
    this.rain.visible = false
    this.scene.add(this.rain)
    this.persp = new THREE.PerspectiveCamera(focalFov(24), 1, 0.5, 40000)
    this.persp.position.set(1768, 9, 2272)
    this.ortho = new THREE.OrthographicCamera(-2000, 2000, 1200, -1200, 1, 40000)
    this.camera = this.persp
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.target.set(2140, 52, 2208)
    // 只许俯视到近水平环视：phi=0 正俯视，phi=π/2 水平；超过则相机落到目标以下形成仰视。
    this.controls.minPolarAngle = 0.08
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04
    this.controls.minDistance = 12
    this.controls.maxDistance = 14000
    this.controls.screenSpacePanning = false
    this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE
    this.controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE
    this.controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN
    this.controls.rotateSpeed = 0.75
    this.controls.update()
    this.clampAboveGround()
    this.hemi = new THREE.HemisphereLight(0x9bc4f0, 0x6b6358, 0.62)
    this.scene.add(this.hemi)
    this.sun = new THREE.DirectionalLight(0xfff1d6, 3.0)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.normalBias = 0.18
    this.sun.shadow.bias = -0.00012
    this.sun.shadow.camera.near = 10
    this.sun.shadow.camera.far = 5200
    const span = 920
    this.sun.shadow.camera.left = -span
    this.sun.shadow.camera.right = span
    this.sun.shadow.camera.top = span
    this.sun.shadow.camera.bottom = -span
    this.scene.add(this.sun, this.sun.target)
    this.waterMat = createWaterMaterial()
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_W + 4000, 2600), this.waterMat)
    this.water.rotation.x = -Math.PI / 2
    this.water.position.set(WORLD_W / 2, 0, WORLD_D - 400)
    this.scene.add(this.water)
    this.applyWeather()
    this.grid = new THREE.GridHelper(WORLD_W, 40, 0xd6b25e, 0xc9c3b6)
    this.grid.position.set(WORLD_W / 2, 0.2, WORLD_D / 2)
    ;(this.grid.material as THREE.Material).transparent = true
    ;(this.grid.material as THREE.Material).opacity = 0.18
    this.grid.visible = false
    this.scene.add(this.grid)
    this.scene.add(this.root)
    this.resize()
    void this.ensurePolyfork()
  }

  private districtMaterial?: THREE.MeshStandardMaterial

  private addUrbanFloor(city: City): void {
    this.districtMaterial?.map?.dispose()
    this.districtMaterial?.dispose()
    this.districtMaterial = undefined
    const plan = districtPlan(city)
    if (!plan) return
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(2048,Math.ceil(plan.width*2))
    canvas.height = Math.min(2048,Math.ceil(plan.depth*2))
    paintDistrict(canvas.getContext('2d')!,plan)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    this.districtMaterial = new THREE.MeshStandardMaterial({map,roughness:1})
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(plan.width,plan.depth),this.districtMaterial)
    mesh.rotation.x = -Math.PI/2
    mesh.position.set(plan.left+plan.width/2,.065,plan.top+plan.depth/2)
    mesh.receiveShadow = true
    this.root.add(mesh)
    for (const p of plan.trees) this.plantTree(this.root,p.x,p.z,p.scale,p.kind)
  }

  resize(): void {
    const c = this.renderer.domElement
    const w = c.clientWidth || 1
    const h = c.clientHeight || 1
    this.renderer.setSize(w, h, false)
    this.persp.aspect = w / h
    this.persp.updateProjectionMatrix()
    this.fitOrtho()
  }

  private fitOrtho(): void {
    const c = this.renderer.domElement
    const dist = this.persp.position.distanceTo(this.controls.target)
    const halfH = Math.max(200, dist * Math.tan((this.persp.fov * Math.PI) / 360))
    const halfW = halfH * ((c.clientWidth || 1) / (c.clientHeight || 1))
    this.ortho.left = -halfW
    this.ortho.right = halfW
    this.ortho.top = halfH
    this.ortho.bottom = -halfH
    this.ortho.position.copy(this.persp.position)
    this.ortho.lookAt(this.controls.target)
    this.ortho.updateProjectionMatrix()
  }

  setProjection(mode: 'persp' | 'ortho'): void {
    this.projection = mode
    this.fitOrtho()
    this.camera = mode === 'ortho' ? this.ortho : this.persp
    this.controls.object = this.camera
    this.controls.update()
  }

  look(eye: [number, number, number], at: [number, number, number]): void {
    this.persp.position.set(eye[0], eye[1], eye[2])
    this.controls.target.set(at[0], at[1], at[2])
    this.clampAboveGround()
    this.fitOrtho()
    this.controls.update()
  }

  setFog(near: number, far: number): void {
    this.fogNear = near
    this.fogFar = far
    this.applyWeather()
  }

  /** 预览时左键拖动环视。建造时左键留给落笔，右键仍然可以转。 */
  setOrbitDrag(on: boolean): void {
    this.controls.mouseButtons.LEFT = (on ? THREE.MOUSE.ROTATE : null) as unknown as THREE.MOUSE
  }

  /** 绕目标转一圈。yaw 绕世界上方，pitch 绕相机右轴。 */
  orbit(yaw: number, pitch: number): void {
    const offset = new THREE.Vector3().subVectors(this.persp.position, this.controls.target)
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), offset)
    if (right.lengthSq() > 1e-8) {
      right.normalize()
      offset.applyAxisAngle(right, pitch)
    }
    const spherical = new THREE.Spherical().setFromVector3(offset)
    spherical.phi = Math.max(this.controls.minPolarAngle, Math.min(this.controls.maxPolarAngle, spherical.phi))
    spherical.makeSafe()
    offset.setFromSpherical(spherical)
    this.persp.position.copy(this.controls.target).add(offset)
    this.clampAboveGround()
    this.controls.update()
    this.trafficBatch?.update(this.vehicles.map(car=>car.mesh))
    if (this.projection === 'ortho') this.fitOrtho()
  }

  setWeather(id: WeatherId): void {
    this.renderer.shadowMap.needsUpdate = true
    this.weather = id
    this.applyWeather()
  }

  /** 全画幅 24 mm 高，垂直视角一步切到该定焦。滚轮只移动机位。 */
  setFocal(mm: number): number {
    this.focal = mm
    this.persp.fov = focalFov(mm)
    this.persp.updateProjectionMatrix()
    this.projection = 'persp'
    this.camera = this.persp
    this.controls.object = this.persp
    this.fitOrtho()
    this.controls.update()
    return this.persp.fov
  }

  shot(): string {
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }

  ground(clientX: number, clientY: number): Pt | null {
    const hit = this.ray(clientX, clientY)
    if (!hit) return null
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
    const point = new THREE.Vector3()
    if (!hit.ray.intersectPlane(plane, point)) return null
    return { x: point.x, z: point.z }
  }

  pick(clientX: number, clientY: number): { id: string; floor: number | null } | null {
    const hit = this.ray(clientX, clientY)
    if (!hit) return null
    const hits = hit.intersectObjects(this.root.children.filter(child=>child.visible), true)
    for (const item of hits) {
      const ranges = item.object.userData.pickRanges as { end: number; id: string; floor: number | null }[] | undefined
      if (ranges && item.faceIndex != null) {
        const found = findPickRange(ranges, item.faceIndex)
        if (found?.id) return { id: found.id, floor: found.floor }
        continue
      }
      let node: THREE.Object3D | null = item.object
      while (node) {
        if (typeof node.userData.pick === 'string') {
          const floor = node.userData.floor
          return { id: node.userData.pick, floor: typeof floor === 'number' ? floor : null }
        }
        node = node.parent
      }
    }
    return null
  }

  private ray(clientX: number, clientY: number): THREE.Raycaster | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    const x = ((clientX - rect.left) / rect.width) * 2 - 1
    const y = -((clientY - rect.top) / rect.height) * 2 + 1
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(x, y), this.camera)
    return ray
  }

  sync(city: City, sim: SimResult, opts: ViewOptions): void {
    const started=performance.now()
    this.renderer.shadowMap.needsUpdate = true
    this.selectionMask?.restore()
    this.selectionOverlay = null
    this.selectionCompatible = !opts.selected || city.objects.some(p=>p.id===opts.selected)
    this.clear(this.root)
    this.grid.visible = opts.grid
    this.addTerrain(city)
    this.addUrbanFloor(city)
    for (const zone of city.zones) this.addZone(zone, opts.selected === zone.id)
    for (const river of city.rivers) this.addRibbon(river.points, river.width, 0.35, 0.35, this.mat('river', 0x2c758c, 0.15), river.id, opts.selected === river.id)
    const terrainDone=performance.now()
    for (const road of city.roads) this.addRoad(road, opts.selected === road.id)
    this.addIntersections(city)
    if (opts.draft && opts.draft.length >= 2) {
      this.addRibbon(opts.draft, opts.draftWidth, opts.draftElevated ? 8 : 0.12, opts.draftElevated ? 8 : 0.12, this.mat('draft', 0xd6b25e, 0.35), '', false)
    }
    const roadsDone=performance.now()
    for (const place of city.objects) this.addPlace(place, false, null)
    if (opts.links) this.addLinks(city, sim)
    const buildingsDone=performance.now()
    this.batchStatic()
    const batchDone=performance.now()
    this.addTraffic(city, sim)
    this.syncBackdrop(city)
    this.polyforkCity = city
    this.decoratePolyfork(city)
    if (this.selectionCompatible) this.updateSelection(city, opts.selected, opts.floor)
    this.syncTimings={terrain:terrainDone-started,roads:roadsDone-terrainDone,buildings:buildingsDone-roadsDone,batch:batchDone-buildingsDone,total:performance.now()-started}
  }

  private syncBackdrop(city: City): void {
    if (this.backdrop) {
      this.scene.remove(this.backdrop)
      this.backdrop.traverse((node) => {
        const m = node as THREE.Mesh
        if (m.geometry) m.geometry.dispose()
        if (m.material && !Array.isArray(m.material)) m.material.dispose()
        if (m instanceof THREE.InstancedMesh) m.dispose()
      })
      this.backdrop = null
      this.backdropMat = null
    }
    this.backdrop = buildHorizonBackdrop(city, (mat) => {
      this.backdropMat = mat
      mat.emissiveIntensity = this.weather === 'night' ? 0.14 : 0
    })
    this.scene.add(this.backdrop)
  }

  /** Selection edits one object, retaining terrain, planting and traffic batches. */
  updateSelection(city: City, id: string | null, floor: number | null): boolean {
    const started=performance.now()
    const place=id ? city.objects.find(p=>p.id===id) : undefined
    if(!this.selectionCompatible || (id && !place)) return false
    this.selectionMask ??= new SelectionMask()
    this.selectionMask.restore()
    if(this.selectionOverlay) {
      const disposal=new THREE.Group()
      disposal.add(this.selectionOverlay)
      this.clear(disposal)
      this.selectionOverlay=null
    }
    if(place) {
      this.selectionMask.hide(this.root.children,place.id)
      this.addPlace(place,true,floor)
      const cityRoot=this.root
      const overlay=new THREE.Group()
      overlay.add(cityRoot.children[cityRoot.children.length-1])
      try {
        this.root=overlay
        this.batchStatic()
      } finally { this.root=cityRoot }
      cityRoot.add(overlay)
      this.selectionOverlay=overlay
    }
    this.renderer.shadowMap.needsUpdate=true
    this.lastSelectionMs=performance.now()-started
    return true
  }

  /** Static geometry is grouped by material; face ranges preserve building/floor picking. */
  private batchStatic(): void {
    this.root.updateMatrixWorld(true)
    const batches = new Map<string, { detail: boolean; material: THREE.Material; cast: boolean; receive: boolean; parts: { geometry: THREE.BufferGeometry; id: string; floor: number | null }[] }>()
    const remove: THREE.Mesh[] = []
    const sources = new Map<THREE.BufferGeometry, THREE.BufferGeometry>()
    this.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.userData.polyforkShared) return
      let ancestor: THREE.Object3D | null = object
      let id = ''; let floor: number | null = null
      while (ancestor) {
        if (typeof ancestor.userData.pick === 'string') { id = ancestor.userData.pick; floor = ancestor.userData.floor ?? null; break }
        ancestor = ancestor.parent
      }
      let base = sources.get(object.geometry)
      if (!base) {
      base = (object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone()) as THREE.BufferGeometry
      // Normalize optional attributes so all static meshes can be merged safely.
      for (const key of Object.keys(base.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(key)) base.deleteAttribute(key)
      if (!base.getAttribute('normal')) base.computeVertexNormals()
      if (!base.getAttribute('uv')) base.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(base.getAttribute('position').count * 2), 2))
      sources.set(object.geometry, base)
      }
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      const groups = Array.isArray(object.material) ? base.groups : [{ start: 0, count: base.getAttribute('position').count, materialIndex: 0 }]
      const count = object instanceof THREE.InstancedMesh ? object.count : 1
      const matrix = new THREE.Matrix4()
      const local = new THREE.Matrix4()
      for (let instance = 0; instance < count; instance++) {
        matrix.copy(object.matrixWorld)
        if (object instanceof THREE.InstancedMesh) { object.getMatrixAt(instance, local); matrix.multiply(local) }
        for (const part of groups) {
          const geometry = new THREE.BufferGeometry()
          const material = materials[part.materialIndex ?? 0]
          for (const name of ['position','normal','uv',...(material.vertexColors ? ['color'] : [])]) {
            const attr = base.getAttribute(name)
            if(!attr) { geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(part.count*3).fill(1),3)); continue }
            geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(attr.array.subarray(part.start * attr.itemSize, (part.start + part.count) * attr.itemSize)), attr.itemSize))
          }
          geometry.applyMatrix4(matrix)
          geometry.computeBoundingBox()
          const bounds = geometry.boundingBox!
          const center = bounds.getCenter(new THREE.Vector3())
          // Large surfaces remain whole; compact objects are culled per 768 m cell.
          const detail = material === this.shared.get('detail-aluminum') || material === this.shared.get('detail-stone')
          const cellSize = detail ? 128 : 768
          const large = bounds.max.x-bounds.min.x > cellSize || bounds.max.z-bounds.min.z > cellSize
          const cell = large ? 'large' : `${Math.floor(center.x/cellSize)},${Math.floor(center.z/cellSize)}`
          const key = `${material.uuid}:${cell}:${object.castShadow}:${object.receiveShadow}`
          if (!batches.has(key)) batches.set(key, {detail, material, cast:object.castShadow, receive:object.receiveShadow, parts:[]})
          batches.get(key)!.parts.push({ geometry, id, floor })
        }
      }
      remove.push(object)
    })
    for (const object of remove) { object.removeFromParent(); if (!object.userData.treeTemplate) object.geometry.dispose(); if (object instanceof THREE.InstancedMesh) object.dispose() }
    // Remove empty source hierarchies left behind by merging thousands of trees.
    const groups: THREE.Group[] = []
    this.root.traverse(node=>{if(node !== this.root && node instanceof THREE.Group) groups.push(node)})
    for(const group of groups.reverse()) if(group.children.length===0) group.removeFromParent()
    for (const source of sources.values()) source.dispose()
    for (const { detail, material, cast, receive, parts } of batches.values()) {
      const geometry = mergeGeometries(parts.map((p) => p.geometry))!
      let end = 0
      const ranges = parts.map((p) => { end += p.geometry.getAttribute('position').count / 3; return { end, id: p.id, floor: p.floor } })
      for (const part of parts) part.geometry.dispose()
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = cast
      mesh.receiveShadow = receive
      mesh.userData.pickRanges = ranges
      if (detail) { geometry.computeBoundingBox(); mesh.userData.detailBounds = geometry.boundingBox }
      this.root.add(mesh)
    }
  }

  tick(city: City): void {
    const dt = this.clock.getDelta()
    this.waterMat.uniforms.uTime.value += dt
    const hour = ((city.clockMin % 1440) + 1440) % 1440 / 60
    const t = Math.min(1, Math.max(0, (hour - 6) / 12))
    const elev = Math.sin(t * Math.PI)
    const azim = -0.35 + t * 2.45
    const alt = 0.28 + Math.max(elev, 0.12) * 0.62
    if (this.sunDir) {
      this.sunDir.set(Math.cos(azim) * Math.cos(alt), Math.sin(alt), Math.sin(azim) * Math.cos(alt)).normalize()
    }
    this.applyWeather(elev)
    const target = this.controls.target
    const now = performance.now()
    if (now - this.shadowAt > 2000 || target.distanceToSquared(this.shadowTarget) > 4) {
      this.renderer.shadowMap.needsUpdate = true
      this.shadowAt = now
      this.shadowTarget.copy(target)
    }
    const sd = this.sunDir ?? new THREE.Vector3(0.62, 0.56, 0.55).normalize()
    this.sun.position.set(target.x + sd.x * 1650, Math.max(320, sd.y * 1650), target.z + sd.z * 1650)
    this.sun.target.position.set(target.x, 0, target.z)
    this.sun.target.updateMatrixWorld()
    this.sky.position.copy(this.camera.position)
    if (this.rain.visible) this.stepRain(dt)
    for (const car of this.vehicles) {
      car.t = (car.t + dt * car.speed) % 1
      const p = pointAlong(car.pts, car.t)
      const q = pointAlong(car.pts, Math.min(0.992, car.t + 0.012))
      const dx = q.x - p.x
      const dz = q.z - p.z
      const len = Math.hypot(dx, dz) || 1
      const nx = (-dz / len) * car.side
      const nz = (dx / len) * car.side
      car.mesh.position.set(p.x + nx, car.y, p.z + nz)
      car.mesh.lookAt(q.x + nx, car.y, q.z + nz)
    }
    this.trafficBatch?.update(this.vehicles.map(car=>car.mesh))
    if (this.projection === 'ortho') this.fitOrtho()
    this.controls.update()
    this.clampAboveGround()
    for(const mesh of this.root.children) {
      if(mesh.userData.detailBounds) mesh.visible=detailVisible(mesh.userData.detailBounds,this.camera.position)
    }
    this.renderer.render(this.scene, this.camera)
  }

  /** 禁止目标沉地、相机穿到地面下或越过水平形成仰视。定焦/剖切/切场景后的 look 也走这里。 */
  private clampAboveGround(): void {
    const minTargetY = 1.2
    const minCamY = 1.5
    if (this.controls.target.y < minTargetY) this.controls.target.y = minTargetY
    const offset = new THREE.Vector3().subVectors(this.persp.position, this.controls.target)
    if (offset.lengthSq() < 1e-8) offset.set(0, 40, 80)
    const spherical = new THREE.Spherical().setFromVector3(offset)
    spherical.phi = Math.max(this.controls.minPolarAngle, Math.min(this.controls.maxPolarAngle, spherical.phi))
    spherical.makeSafe()
    offset.setFromSpherical(spherical)
    this.persp.position.copy(this.controls.target).add(offset)
    if (this.persp.position.y < minCamY) this.persp.position.y = minCamY
    if (this.projection === 'ortho') this.ortho.position.copy(this.persp.position)
  }

  private addTerrain(city: City): void {
    const { cols, rows, cell } = city.terrain
    const baked = bake(city)
    const canvas = document.createElement('canvas')
    canvas.width = cols
    canvas.height = rows
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const img = ctx.createImageData(cols, rows)
    const groundRandom = plantRandom("terrain-grain")
    for (let i = 0; i < baked.length; i++) {
      const kind = baked[i]
      const x=i%cols, z=Math.floor(i/cols)
      const n = Math.round(4*Math.sin(x*.16+2*Math.cos(z*.13))*Math.cos(z*.19+x*.08)+8*(groundRandom()-.5))
      const color = kind === OCEAN ? [0, 0, 0, 0] : kind === RIVER ? [44, 117, 140, 255] : kind === SHORE ? [208, 192, 162, 255] : [96+n, 114+n, 78+Math.round(n*.6), 255]
      const o = i * 4
      img.data[o] = color[0]
      img.data[o + 1] = color[1]
      img.data[o + 2] = color[2]
      img.data[o + 3] = color[3]
    }
    ctx.putImageData(img, 0, 0)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    const land = new THREE.Mesh(
      new THREE.PlaneGeometry(cols * cell, rows * cell),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, alphaTest: 0.5 }),
    )
    land.rotation.x = -Math.PI / 2
    land.position.set((cols * cell) / 2, 0.02, (rows * cell) / 2)
    land.receiveShadow = true
    this.root.add(land)
    let apronMat = this.shared.get('apron') as THREE.MeshStandardMaterial | undefined
    if (!apronMat) {
      apronMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: createApronTexture(), roughness: 1, metalness: 0 })
      this.shared.set('apron', apronMat)
    }
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(24000, 20000),
      apronMat,
    )
    apron.rotation.x = -Math.PI / 2
    apron.position.set(WORLD_W / 2, -0.08, WORLD_D / 2)
    apron.receiveShadow = true
    this.root.add(apron)
  }

  private addZone(zone: Place, selected: boolean): void {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(zone.length, zone.width),
      new THREE.MeshStandardMaterial({
        color: zoneColor(zone.catalogId),
        transparent: true,
        opacity: selected ? 0.28 : 0.14,
        roughness: 1,
        depthWrite: false,
      }),
    )
    const holder = new THREE.Group()
    holder.position.set(zone.x, 0.25, zone.z)
    holder.rotation.y = (-zone.rot * Math.PI) / 180
    mesh.rotation.x = -Math.PI / 2
    mesh.userData.pick = zone.id
    holder.add(mesh)
    this.root.add(holder)
  }

  private addRoad(road: Poly, selected: boolean): void {
    const elevated = road.catalogId === 'elevated' || road.catalogId === 'sea-approach' || road.catalogId === 'bridge'
    const y0 = elevated ? Math.max(road.height, 4.5) : 0.18
    const y1 = road.catalogId === 'ramp' ? Math.max(road.height, 0.18) : y0
    const color = roadColor(road.catalogId)
    const surface = !elevated && road.catalogId !== 'ramp' && road.catalogId !== 'walk'
    if (surface) {
      const walkW = 3.4
      const walkOff = road.width / 2 + walkW / 2 + 0.2
      this.addRibbon(road.points, walkW, 0.24, 0.24, this.urbanMat(), '', false, walkOff)
      this.addRibbon(road.points, walkW, 0.24, 0.24, this.urbanMat(), '', false, -walkOff)
      const curb = this.mat('curb-stone', 0xb8b4a9, .88)
      for (const side of [-1, 1]) {
        this.addRibbon(road.points, .32, .32, .32, curb, '', false, side * (road.width / 2 + .18))
        this.addRibbon(road.points, .12, .225, .225, this.mat('edge-white', 0xe6e4d9, .8), '', false, side * (road.width / 2 - .45))
      }
      this.addLamps(road.points, road.width)
    }
    const deck = surface ? this.asphaltMat() : this.mat(road.catalogId, color, 0.92)
    this.addRibbon(road.points, road.width, road.catalogId === 'ramp' ? 0.3 : y0, y1, deck, road.id, selected)
    if (surface && road.width >= 12) this.addRibbon(road.points, 0.22, y0 + 0.04, y0 + 0.04, this.mat('lane', 0xe6d48a, 0.55), '', false)
    if (surface && road.width >= 18) {
      const mark = this.mat('lane-white', 0xf7f4ee, 0.55)
      const off = road.width * 0.22
      this.addRibbon(road.points, 0.16, y0 + 0.045, y0 + 0.045, mark, '', false, off)
      this.addRibbon(road.points, 0.16, y0 + 0.045, y0 + 0.045, mark, '', false, -off)
    }
    if (surface) this.addStreetTrees(road.points, road.width)
    if (y0 > 3) {
      const step = Math.max(32, road.width)
      const length = pathLength(road.points)
      const count = Math.max(2, Math.floor(length / step))
      for (let i = 0; i <= count; i++) {
        const p = pointAlong(road.points, count === 0 ? 0 : i / count)
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, y0, 8), this.mat('pier', 0x9aa0a4, 0.7))
        pier.position.set(p.x, y0 / 2, p.z)
        pier.castShadow = true
        this.root.add(pier)
      }
    }
  }

  private addLamps(points: Pt[], width: number): void {
    const length = pathLength(points)
    if (length < 40 || length > 1800) return
    const count = Math.floor(length / 28)
    for (let i = 1; i < count; i++) {
      const t = i / count
      const p = pointAlong(points, t)
      const q = pointAlong(points, Math.min(0.998, t + 0.02))
      const dx = q.x - p.x
      const dz = q.z - p.z
      const len = Math.hypot(dx, dz) || 1
      const nx = -dz / len
      const nz = dx / len
      const side = i % 2 === 0 ? 1 : -1
      const x = p.x + nx * side * (width / 2 + 2.3)
      const z = p.z + nz * side * (width / 2 + 2.3)
      const heading = Math.atan2(dx, dz)
      const poleMat = this.mat('lamp', 0x262c32, 0.38)
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 7.2, 6), poleMat)
      pole.position.set(x, 3.6, z)
      this.root.add(pole)
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), poleMat)
      arm.position.set(x - nx * side * 0.72, 7.12, z - nz * side * 0.72)
      arm.rotation.y = heading
      this.root.add(arm)
      const headMat = this.mat('lamp-head', 0xf6e6c0, 0.32)
      headMat.emissive.set(0xf6d89a)
      headMat.emissiveIntensity = 0.55
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 0.32), headMat)
      head.position.set(x - nx * side * 1.35, 7.06, z - nz * side * 1.35)
      head.rotation.y = heading
      this.root.add(head)
    }
  }

  /** Adds crisp zebra crosswalks at surface road intersections (batched into lane-white). */
  private addIntersections(city: City): void {
    const surfaceRoads = city.roads.filter(
      (r) => !['elevated', 'sea-approach', 'bridge', 'ramp', 'walk'].includes(r.catalogId) && r.points.length >= 2,
    )
    const markMat = this.mat('lane-white', 0xefece4, 0.65)
    const seen = new Set<string>()
    for (let i = 0; i < surfaceRoads.length; i++) {
      const a = surfaceRoads[i]
      for (let j = i + 1; j < surfaceRoads.length; j++) {
        const b = surfaceRoads[j]
        const a0 = a.points[0], a1 = a.points[a.points.length - 1]
        const b0 = b.points[0], b1 = b.points[b.points.length - 1]
        const dax = a1.x - a0.x, daz = a1.z - a0.z
        const dbx = b1.x - b0.x, dbz = b1.z - b0.z
        const denom = dax * dbz - daz * dbx
        if (Math.abs(denom) < 1e-3) continue
        const t = ((b0.x - a0.x) * dbz - (b0.z - a0.z) * dbx) / denom
        const u = ((b0.x - a0.x) * daz - (b0.z - a0.z) * dax) / denom
        if (t < 0.01 || t > 0.99 || u < 0.01 || u > 0.99) continue
        const ix = a0.x + t * dax
        const iz = a0.z + t * daz
        const key = `${Math.round(ix / 8)},${Math.round(iz / 8)}`
        if (seen.has(key)) continue
        seen.add(key)
        const addZebra = (dirX: number, dirZ: number, roadW: number, crossW: number) => {
          const len = Math.hypot(dirX, dirZ) || 1
          const ux = dirX / len, uz = dirZ / len
          const nx = -uz, nz = ux
          const heading = Math.atan2(ux, uz)
          const stripeCount = Math.max(3, Math.floor((roadW - 2.4) / 1.5))
          for (const side of [-1, 1]) {
            const dist = crossW / 2 + 2.6
            const cx = ix + ux * side * dist
            const cz = iz + uz * side * dist
            for (let k = 0; k < stripeCount; k++) {
              const frac = stripeCount === 1 ? 0 : k / (stripeCount - 1) - 0.5
              const off = frac * (roadW - 2.8)
              const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 2.8), markMat)
              stripe.position.set(cx + nx * off, 0.215, cz + nz * off)
              stripe.rotation.y = heading
              stripe.receiveShadow = true
              this.root.add(stripe)
            }
          }
        }
        addZebra(dax, daz, a.width, b.width)
        addZebra(dbx, dbz, b.width, a.width)
      }
    }
  }

  private addRibbon(points: Pt[], width: number, y0: number, y1: number, material: THREE.Material, id: string, selected: boolean, offset = 0): void {
    if (points.length < 2) return
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    const left: THREE.Vector3[] = []
    const right: THREE.Vector3[] = []
    const distAt: number[] = []
    let dist = 0
    for (let i = 0; i < points.length; i++) {
      if (i > 0) dist += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)
      distAt.push(dist)
      const prev = points[Math.max(0, i - 1)]
      const next = points[Math.min(points.length - 1, i + 1)]
      const dx = next.x - prev.x
      const dz = next.z - prev.z
      const len = Math.hypot(dx, dz) || 1
      const nx = -dz / len
      const nz = dx / len
      const y = y0 + ((y1 - y0) * i) / (points.length - 1)
      const ox = nx * offset
      const oz = nz * offset
      left.push(new THREE.Vector3(points[i].x + nx * width / 2 + ox, y, points[i].z + nz * width / 2 + oz))
      right.push(new THREE.Vector3(points[i].x - nx * width / 2 + ox, y, points[i].z - nz * width / 2 + oz))
    }
    for (let i = 0; i < points.length; i++) {
      positions.push(left[i].x, left[i].y, left[i].z, right[i].x, right[i].y, right[i].z)
      const u = distAt[i] / 8
      uvs.push(u, 0, u, width / 8)
    }
    for (let i = 0; i < points.length - 1; i++) {
      const a = i * 2
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, material)
    mesh.castShadow = y0 > 2
    mesh.receiveShadow = true
    if (id) mesh.userData.pick = id
    this.root.add(mesh)
    if (selected) {
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(p.x, y0 + 0.4, p.z))), new THREE.LineBasicMaterial({ color: 0xd6b25e }))
      this.root.add(line)
    }
  }

  private addPlace(place: Place, selected: boolean, floor: number | null): void {
    const item = getItem(place.catalogId)
    const group = new THREE.Group()
    group.position.set(place.x, 0, place.z)
    group.rotation.y = (-place.rot * Math.PI) / 180
    group.userData.pick = place.id
    const h = Math.max(place.height, item.group === 'park' ? 0.4 : place.height)
    if (item.group === 'park' || item.group === 'zone') {
      const stone = place.catalogId === 'plaza'
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(place.length, stone ? 0.28 : 0.4, place.width),
        stone ? this.urbanMat() : item.group === 'park' ? this.grassMat() : this.mat(place.catalogId, 0x888888, .92),
      )
      if (!stone) scalePlaneUvs(pad.geometry,place.length,place.width,Math.max(place.length,place.width))
      pad.position.y = 0.22
      pad.receiveShadow = true
      pad.userData.pick = place.id
      group.add(pad)
      if (stone) this.addBenches(group, place.length, place.width)
      else if (item.group === 'park') {
        // Framed stone sidewalk border grounds the park organically into the street grid
        const curbMat = this.mat('park-curb', 0xc2bab0, 0.9)
        const bw = 2.2
        for (const sz of [-1, 1]) {
          const edge = new THREE.Mesh(new THREE.BoxGeometry(place.length + bw * 2, 0.32, bw), curbMat)
          edge.position.set(0, 0.24, sz * (place.width / 2 + bw / 2))
          edge.receiveShadow = true
          group.add(edge)
        }
        for (const sx of [-1, 1]) {
          const edge = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.32, place.width), curbMat)
          edge.position.set(sx * (place.length / 2 + bw / 2), 0.24, 0)
          edge.receiveShadow = true
          group.add(edge)
        }
        this.addTrees(group, place.length, place.width)
        for (const route of parkPaths(place.length,place.width)) for(let i=1;i<route.points.length;i++) {
          const a=route.points[i-1], b=route.points[i]
          const dx=b.x-a.x,dz=b.z-a.z
          const path=new THREE.Mesh(new THREE.BoxGeometry(route.width,.08,Math.hypot(dx,dz)+.15),this.mat('park-gravel',0xc6b99a,.96))
          path.position.set((a.x+b.x)/2,.46,(a.z+b.z)/2)
          path.rotation.y=Math.atan2(dx,dz)
          path.receiveShadow=true
          group.add(path)
        }
        this.addBenches(group, place.length, place.width)
      }
    } else if (item.flags.berth) {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(place.length, 2.2, place.width), this.mat('berth', 0x8d8680, 0.72))
      deck.position.y = 1.2
      deck.castShadow = true
      group.add(deck)
    } else {
      const slices = buildingFloors(place.catalogId, place.length, place.width, place.height, Math.round(place.length + place.height))
      const shown = slices.filter((s) => floor == null || s.index <= floor)
      const glass = this.glassSkin(place)
      const form = massingOf(place.name, item.group, place.height)
      for (const s of shown) {
        const skin = s.skin === 'glass' ? glass : s.skin
        const plates = platesFor(form, s)
        plates.forEach((plate) => {
          const mesh = this.addMass(group, plate.length, s.height, plate.width, s.y0 + s.height / 2, skin, true, plate.x, plate.z, plate.round)
          mesh.userData.pick = place.id
          mesh.userData.floor = s.index
          this.addFacadeDetails(group, plate, s.y0, s.height, s.index, place.id, s.skin, s.use)
          if (s.skin === 'glass' || s.skin === 'masonry') {
            const band = plate.round
              ? new THREE.Mesh(new THREE.CylinderGeometry(plate.length / 2 + 0.12, plate.length / 2 + 0.12, 0.1, 24), this.mat('mullion', 0xe7eef2, 0.28))
              : new THREE.Mesh(new THREE.BoxGeometry(plate.length + 0.18, 0.1, plate.width + 0.18), this.mat('mullion', 0xe7eef2, 0.28))
            band.position.set(plate.x, s.y0 + s.height - 0.05, plate.z)
            band.userData.pick = place.id
            band.userData.floor = s.index
            group.add(band)
          }
          if (s.use === '住宅' && !plate.round && form !== 'twin') {
            const bal = new THREE.Mesh(new THREE.BoxGeometry(plate.length * 0.7, 0.16, 1.25), this.mat('balcony', 0xe4d9c8, 0.62))
            bal.position.set(plate.x, s.y0 + 0.2, plate.z + plate.width / 2 + 0.5)
            bal.userData.pick = place.id
            bal.userData.floor = s.index
            group.add(bal)
          }
        })
        if (floor === s.index) {
          const edges = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(s.length + 1.1, s.height + 0.3, s.width + 1.1)),
            new THREE.LineBasicMaterial({ color: 0xd6b25e }),
          )
          edges.position.y = s.y0 + s.height / 2
          group.add(edges)
        }
      }
      const top = slices[slices.length - 1]
      if (top && (floor == null || floor >= top.index)) {
        if (place.height > 36 && item.group === 'home') {
          this.addRoof(group, top.y0 + top.height, top.length, top.width, form)
        } else if (item.group !== 'office' && item.group !== 'industry' && place.height >= 8) {
          // Crisp parapet rim & subtle HVAC units break flat mid-rise/commercial roof boxes
          const roofY = top.y0 + top.height
          const parMat = this.mat('parapet', 0xbab6ac, 0.78)
          const ph = 0.85, pt = 0.55
          for (const sz of [-1, 1]) {
            const p = new THREE.Mesh(new THREE.BoxGeometry(top.length, ph, pt), parMat)
            p.position.set(0, roofY + ph / 2, sz * (top.width / 2 - pt / 2))
            p.castShadow = true
            p.receiveShadow = true
            group.add(p)
          }
          for (const sx of [-1, 1]) {
            const p = new THREE.Mesh(new THREE.BoxGeometry(pt, ph, Math.max(0.5, top.width - pt * 2)), parMat)
            p.position.set(sx * (top.length / 2 - pt / 2), roofY + ph / 2, 0)
            p.castShadow = true
            p.receiveShadow = true
            group.add(p)
          }
          if (top.length >= 16 && top.width >= 12) {
            const hvac = new THREE.Mesh(new THREE.BoxGeometry(Math.min(5.5, top.length * 0.2), 1.4, Math.min(4.2, top.width * 0.2)), this.mat('mech', 0x9aa3a8, 0.42))
            hvac.position.set(top.length * 0.14, roofY + 0.7, -top.width * 0.12)
            hvac.castShadow = true
            group.add(hvac)
          }
        }
      }
      const tower = slices.filter((s) => s.use === '标准层')
      const towerShown = tower.filter((s) => floor == null || s.index <= floor)
      if (form === 'slab' && towerShown.length >= 4) {
        const y0 = towerShown[0].y0
        const last = towerShown[towerShown.length - 1]
        const y1 = last.y0 + last.height
        const hw = towerShown[0].length / 2
        const hd = towerShown[0].width / 2
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const fin = new THREE.Mesh(new THREE.BoxGeometry(0.7, y1 - y0, 0.7), this.mat('fin', 0xd7dee6, 0.28))
            fin.position.set(sx * (hw - 0.02), (y0 + y1) / 2, sz * (hd - 0.02))
            fin.userData.pick = place.id
            fin.userData.floor = last.index
            group.add(fin)
          }
        }
      }
      const lobby = slices.find((s) => s.use === '大堂' || s.use === '商业临街' || s.use === '门厅')
      if (lobby && (floor == null || floor >= lobby.index)) {
        const span = Math.min(lobby.length * 0.62, 28)
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(span, 0.16, 2.8), this.mat('canopy', 0x2a3036, 0.36))
        canopy.position.set(0, Math.max(3.1, lobby.height * 0.72), lobby.width / 2 + 1.2)
        canopy.userData.pick = place.id
        canopy.userData.floor = lobby.index
        group.add(canopy)
        for (const sx of [-1, 1]) {
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 3.05, 6), this.mat('canopy-col', 0x2a3036, 0.4))
          col.position.set(sx * (span / 2 - 0.35), 1.52, lobby.width / 2 + 2.35)
          col.userData.pick = place.id
          col.userData.floor = lobby.index
          group.add(col)
        }
      }
      if (item.group === 'industry' || item.id === 'wh' || item.id === 'cold') {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(place.length * 1.02, 0.6, place.width * 1.02), this.mat('roof', 0x667078, 0.45))
        roof.position.y = h + 0.3
        group.add(roof)
      }
      if (item.id === 'yard') this.addContainers(group, place.length, place.width, h)
    }
    if (selected) {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(place.length + 1.2, Math.max(h, 2) + 1.2, place.width + 1.2)),
        new THREE.LineBasicMaterial({ color: 0xd6b25e }),
      )
      edges.position.y = Math.max(h, 2) / 2
      group.add(edges)
    }
    this.root.add(group)
  }

  /** Repeated facade elements share one instanced draw per floor, and follow cutaways. */
  private addFacadeDetails(group: THREE.Group, plate: { length: number; width: number; x: number; z: number; round: boolean }, y: number, height: number, floor: number, id: string, skin: string, use: string): void {
    if (plate.round || height < 1) return
    const pieces: { x: number; y: number; z: number; w: number; h: number; d: number }[] = []
    const glass = skin === 'glass'
    const masonry = skin === 'masonry'
    const industrial = skin === 'industry' || skin === 'logistics'
    if (!glass && !masonry && !industrial) return
    const add = (x: number, yy: number, z: number, w: number, h: number, d: number) => pieces.push({ x: x + plate.x, y: yy, z: z + plate.z, w, h, d })
    // Four elevations: projecting mullions / window reveals give real parallax and shadows.
    for (const side of [-1, 1]) {
      const nx = Math.max(1, Math.min(24, Math.floor(plate.length / (industrial ? 8 : 4))))
      const nz = Math.max(1, Math.min(24, Math.floor(plate.width / (industrial ? 8 : 4))))
      for (let i = 0; i <= nx; i++) add(-plate.length / 2 + i * plate.length / nx, y + height / 2, side * (plate.width / 2 + .12), glass ? .14 : .28, height, .34)
      for (let i = 0; i <= nz; i++) add(side * (plate.length / 2 + .12), y + height / 2, -plate.width / 2 + i * plate.width / nz, .34, height, glass ? .14 : .28)
      if (use === '住宅') {
        // Balcony parapets and returns turn flat slabs into inhabited residential facades.
        add(0, y + 1.1, side * (plate.width / 2 + 1), plate.length * .7, .16, .12)
        for (let i = -1; i <= 1; i++) add(i * plate.length * .35, y + .6, side * (plate.width / 2 + .5), .12, 1.1, 1.1)
      }
      if (industrial) add(0, y + height * .8, side * (plate.width / 2 + .2), plate.length, .35, .65)
    }
    const material = this.mat(glass ? 'detail-aluminum' : 'detail-stone', glass ? 0x9baab2 : 0xc8c1b3, glass ? .38 : .8)
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, pieces.length)
    const transform = new THREE.Object3D()
    pieces.forEach((piece, i) => {
      transform.position.set(piece.x, piece.y, piece.z)
      transform.scale.set(piece.w, piece.h, piece.d)
      transform.updateMatrix()
      mesh.setMatrixAt(i, transform.matrix)
    })
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.pick = id
    mesh.userData.floor = floor
    mesh.computeBoundingSphere()
    group.add(mesh)
  }

  private grassMat(): THREE.MeshStandardMaterial {
    const key='living-meadow'
    let mat=this.shared.get(key) as THREE.MeshStandardMaterial | undefined
    if(!mat) {
      const texture=new THREE.DataTexture(grassPixels(),128,128)
      texture.colorSpace=THREE.SRGBColorSpace
      texture.wrapS=texture.wrapT=THREE.RepeatWrapping
      texture.magFilter=THREE.LinearFilter
      texture.minFilter=THREE.LinearMipmapLinearFilter
      texture.generateMipmaps=true
      texture.needsUpdate=true
      mat=new THREE.MeshStandardMaterial({map:texture,roughness:1})
      this.shared.set(key,mat)
    }
    return mat
  }

  private addTrees(group: THREE.Group, length: number, width: number): void {
    for (const plant of (this.plantCache ??= new PlantCache()).get(length, width, String(group.userData.pick))) {
      if (!plant.shrub) {
        this.plantTree(group, plant.x, plant.z, plant.scale, plant.kind)
      } else {
        const random = plantRandom(`${group.userData.pick}:${plant.x}:${plant.z}`)
        const shrub = new THREE.Group()
        shrub.position.set(plant.x, .42, plant.z)
        for (let i=0; i<3; i++) {
          const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(plant.scale * (.65+random()*.35), 1), this.mat('shrub-'+i, [0x456735,0x637c41,0x354f2f][i], .96))
          leaf.position.set((random()-.5)*plant.scale, plant.scale*.45, (random()-.5)*plant.scale)
          leaf.scale.set(1,.6+random()*.3,1)
          bakeCanopyTint(leaf.geometry)
          ;(leaf.material as THREE.MeshStandardMaterial).vertexColors=true
          shrub.add(leaf)
        }
        group.add(shrub)
      }
    }
  }

  private addBenches(group: THREE.Group, length: number, width: number): void {
    for (let i = 0; i < 4; i++) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.45, 0.7), this.mat('bench', 0x8a6248, 0.7))
      const side = i % 2 === 0 ? -1 : 1
      bench.position.set((i < 2 ? -1 : 1) * length * 0.28, 0.45, side * width * 0.28)
      group.add(bench)
    }
  }

  private plantTree(parent: THREE.Object3D, x: number, z: number, scale: number, kind = 0): void {
    const species = ((kind % 5) + 5) % 5
    const random = plantRandom(`${x}:${z}:${kind}`)
    const rotation = random() * Math.PI * 2
    const lean = (random()-.5)*.07
    const sx=.85+random()*.3, sy=.9+random()*.2, sz=.85+random()*.3
    const variant=Math.floor(random()*8)
    const key=`${species}:${variant}`
    this.treeTemplates ??= new Map()
    let template=this.treeTemplates.get(key)
    if(!template) {
      template=this.makeTree(species,variant)
      this.treeTemplates.set(key,template)
    }
    const tree=template.clone(true)
    // Template geometry stays CPU-only: batching transforms a separate copy.
    tree.traverse(node=>{if(node instanceof THREE.Mesh) node.userData.treeTemplate=true})
    tree.rotation.set(0,rotation,lean)
    tree.scale.set(sx*scale,sy*scale,sz*scale)
    tree.position.set(x,0,z)
    parent.add(tree)
  }

  private makeTree(species: number, variant: number): THREE.Group {
    const scale=1
    const tree = new THREE.Group()
    const trunkMat = this.mat('trunk', 0x6a4e3c, 0.84)
    if (species === 1) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * scale, 0.2 * scale, 1.3 * scale, 6), trunkMat)
      trunk.position.y = 0.65 * scale
      tree.add(trunk)
      const greens = [0x1d3a2c, 0x2a5340, 0x163024]
      for (let i = 0; i < 4; i++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry((1.15 - i * 0.22) * scale, 1.7 * scale, 8), this.mat('cedar' + i, greens[i % 3], 0.9))
        cone.position.y = (1.35 + i * 1.2) * scale
        tree.add(cone)
      }
    } else if (species === 2) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * scale, 0.14 * scale, 3.6 * scale, 6), trunkMat)
      trunk.position.y = 1.8 * scale
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.05 * scale, 8, 6), this.mat('ginkgo', 0xa3b862, 0.72))
      crown.scale.set(1.55, 0.72, 1.35)
      crown.position.y = 3.85 * scale
      const fan = new THREE.Mesh(new THREE.SphereGeometry(0.72 * scale, 8, 5), this.mat('ginkgo-tip', 0xc4ce7f, 0.66))
      fan.scale.set(1.2, 0.85, 0.7)
      fan.position.y = 4.35 * scale
      tree.add(trunk, crown, fan)
    } else if (species === 3) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * scale, 0.18 * scale, 3.5 * scale, 6), trunkMat)
      trunk.position.y = 1.75 * scale
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.7 * scale, 10, 7), this.mat('plane', 0x6e9a48, 0.84))
      crown.scale.set(1.1, .72, .9)
      crown.position.y = 3.55 * scale
      const under = new THREE.Mesh(new THREE.SphereGeometry(1.35 * scale, 8, 6), this.mat('plane-deep', 0x3f6a34, 0.88))
      under.position.y = 3.22 * scale
      tree.add(trunk, crown, under)
    } else if (species === 4) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * scale, 0.16 * scale, 4.6 * scale, 6), this.mat('palm-trunk', 0x8a6a42, 0.8))
      trunk.position.y = 2.3 * scale
      tree.add(trunk)
      for (let i = 0; i < 8; i++) {
        const ay = (i / 8) * Math.PI * 2
        const frond = new THREE.Mesh(new THREE.BoxGeometry(0.18 * scale, 0.06 * scale, 1.85 * scale), this.mat('frond', 0x2a7a3e, 0.82))
        frond.position.set(Math.sin(ay) * 0.7 * scale, 4.45 * scale, Math.cos(ay) * 0.7 * scale)
        frond.rotation.order = 'YXZ'
        frond.rotation.y = ay
        frond.rotation.x = 1.05
        tree.add(frond)
      }
    } else {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.24 * scale, 2.1 * scale, 6), trunkMat)
      trunk.position.y = 1.05 * scale
      tree.add(trunk)
      const blobs: [number, number, number, number, number][] = [
        [0x2f6a3c, -0.55, 2.35, 0.1, 1.25],
        [0x3f7a48, 0.6, 2.7, -0.15, 1.4],
        [0x245232, 0.05, 3.15, 0.35, 1.05],
      ]
      blobs.forEach((b, i) => {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(b[4] * scale, 8, 6), this.mat('leaf' + i, b[0], 0.88))
        leaf.scale.set(1.15, 0.78, 1.05)
        leaf.position.set(b[1] * scale, b[2] * scale, b[3] * scale)
        tree.add(leaf)
      })
    }
    // Visible forked branches under asymmetrical crowns.
    for(const direction of [-1,1]) {
      const branch=new THREE.Mesh(new THREE.CylinderGeometry(.055*scale,.12*scale,1.65*scale,5),trunkMat)
      branch.position.set(direction*.32*scale,2.15*scale,0)
      branch.rotation.z=direction*.55
      tree.add(branch)
    }
    const random = plantRandom(`${species}:${variant}`)
    tree.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return
      node.castShadow = true
      node.receiveShadow = true
      if (!(node.geometry instanceof THREE.SphereGeometry)) return
      // Continuous radial perturbation keeps duplicated sphere seams closed.
      const pos = node.geometry.getAttribute('position')
      const phase = random()*6.28
      for (let i=0;i<pos.count;i++) {
        const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i)
        const factor = 1 + .12*Math.sin(x*3/scale+phase)*Math.cos(z*4/scale-phase)*Math.sin(y*3/scale+1)
        pos.setXYZ(i,x*factor,y*factor,z*factor)
      }
      node.geometry.computeVertexNormals()
      bakeCanopyTint(node.geometry)
      ;(node.material as THREE.MeshStandardMaterial).vertexColors=true
    })
    return tree
  }

  private addRoof(group: THREE.Group, y: number, length: number, width: number, form: Massing = 'slab'): void {
    if (form === 'round') {
      const radius = Math.min(length, width) * 0.28
      const core = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.08, 3.6, 16), this.skinMat('crown'))
      core.position.y = y + 1.8
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 7, 6), this.mat('mast', 0xd5dbe0, 0.32))
      mast.position.set(0, y + 5.4, 0)
      group.add(core, mast)
      return
    }
    if (form === 'twin') {
      const spots = [
        { x: -length * 0.24, z: width * 0.08, w: length * 0.22, d: width * 0.24 },
        { x: length * 0.24, z: -width * 0.16, w: length * 0.2, d: width * 0.18 },
      ]
      for (const s of spots) {
        const core = new THREE.Mesh(new THREE.BoxGeometry(s.w, 2.8, s.d), this.skinMat('crown'))
        core.position.set(s.x, y + 1.4, s.z)
        group.add(core)
      }
      return
    }
    if (form === 'angle') {
      const core = new THREE.Mesh(new THREE.BoxGeometry(length * 0.22, 3.4, width * 0.28), this.skinMat('crown'))
      core.position.set(-length * 0.26, y + 1.7, width * 0.08)
      group.add(core)
      return
    }
    if (form === 'step') {
      const core = new THREE.Mesh(new THREE.BoxGeometry(length * 0.22, 2.4, width * 0.22), this.skinMat('crown'))
      core.position.set(0, y + 1.2, -width * 0.12)
      group.add(core)
      return
    }
    const core = new THREE.Mesh(new THREE.BoxGeometry(length * 0.24, 2.6, width * 0.24), this.skinMat('crown'))
    core.position.y = y + 1.6
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.1, 10), this.mat('mech', 0x9aa3a8, 0.42))
    tank.position.set(length * 0.16, y + 1.05, -width * 0.1)
    const tank2 = tank.clone()
    tank2.position.x = -length * 0.16
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 7, 6), this.mat('mast', 0xd5dbe0, 0.32))
    mast.position.set(0, y + 5.2, 0)
    group.add(core, tank, tank2, mast)
  }

  private addContainers(group: THREE.Group, length: number, width: number, h: number): void {
    const colors = [0xc4553a, 0x2f5f8a, 0xd6b25e]
    for (let i = 0; i < 5; i++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(6, 2.6, 2.4), this.mat('box' + i, colors[i % 3], 0.55))
      box.position.set(-length / 4 + i * 7, h + 1.3, width / 4)
      box.castShadow = true
      group.add(box)
    }
  }

  private addLinks(city: City, sim: SimResult): void {
    const at = new Map(city.objects.map((o) => [o.id, o]))
    const ranked = sim.links.slice().sort((a, b) => b.amount - a.amount).slice(0, 48)
    for (const link of ranked) {
      const a = at.get(link.from)
      const b = at.get(link.to)
      if (!a || !b) continue
      const y = 18 + Math.min(80, link.amount)
      const mid = new THREE.Vector3((a.x + b.x) / 2, y, (a.z + b.z) / 2)
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(a.x, 8, a.z), mid, new THREE.Vector3(b.x, 8, b.z))
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(18))
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: KIND_COLOR[link.kind] ?? 0xd6b25e, transparent: true, opacity: 0.8 }))
      this.root.add(line)
    }
  }

  private addTraffic(city: City, sim: SimResult): void {
    this.vehicles = []
    const roads = city.roads.filter((r) => r.catalogId !== 'walk' && r.points.length > 1)
    const count = Math.max(0, Math.min(72, Math.round(sim.kpis.jobMatched / 18 + sim.kpis.shipped / 20)))
    for (let i = 0; i < count && roads.length; i++) {
      const road = roads[i % roads.length]
      const car = new THREE.Group()
      const y = road.catalogId === 'elevated' || road.catalogId === 'bridge' || road.catalogId === 'sea-approach' ? Math.max(road.height, 4.5) + 0.22 : 0.2
      const side = ((i % 3) - 1) * Math.min(4.2, road.width * 0.18)
      this.vehicles.push({ mesh: car, pts: road.points, t: (i * 0.137) % 1, speed: 0.035 + (i % 5) * 0.012, y, side })
    }
    this.trafficBatch = new TrafficBatch(this.vehicles.length,this.mat('traffic-body',0xffffff,.42),this.mat('cabin',0x1c2a32,.16))
    this.root.add(this.trafficBatch.body,this.trafficBatch.cabin)
    this.trafficBatch.update(this.vehicles.map(car=>car.mesh))
    const ships = Math.max(0, Math.min(6, Math.round(sim.kpis.sea / 80)))
    for (let i = 0; i < ships; i++) {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(18, 3, 5), this.mat('ship', 0xf4f1ea, 0.4))
      hull.position.set(4300 + i * 140, 2, WORLD_D - 500 - (i % 2) * 80)
      this.root.add(hull)
    }
  }

  private glassSkin(place: Place): 'glass' | 'glass-bronze' | 'glass-green' {
    if (place.catalogId === 'hq' || place.catalogId === 'mixed') return 'glass-bronze'
    if (place.catalogId === 'lab') return 'glass-green'
    const n = [...place.name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 3
    return n === 0 ? 'glass' : n === 1 ? 'glass-bronze' : 'glass-green'
  }

  private addMass(group: THREE.Group, w: number, h: number, d: number, y: number, skin: 'glass' | 'glass-bronze' | 'glass-green' | 'masonry' | 'industry' | 'logistics' | 'crown', shadow = false, x = 0, z = 0, round = false): THREE.Mesh {
    const geo = round
      ? new THREE.CylinderGeometry(Math.min(w, d) / 2, Math.min(w, d) / 2, h, 24)
      : new THREE.BoxGeometry(w, h, d)
    if (skin === 'glass' || skin === 'glass-bronze' || skin === 'glass-green' || skin === 'masonry') mapFacadeUvs(geo,w,h,d,y,String(group.userData.pick),round)
    const facade = this.skinMat(skin)
    const roof = this.mat('roof-concrete', 0xbfc4c2, .88)
    if(!roof.map) {
      const pixels=new Uint8Array(64*64*4)
      for(let i=0;i<4096;i++) {
        const tx=i%64,ty=Math.floor(i/64)
        const tone=tx===0 || ty===0 ? 168 : tx===1 || ty===1 ? 249 : 224+(i*17)%9
        pixels.set([tone,tone,tone,255],i*4)
      }
      const map=new THREE.DataTexture(pixels,64,64)
      map.wrapS=map.wrapT=THREE.RepeatWrapping
      map.generateMipmaps=true
      map.minFilter=THREE.LinearMipmapLinearFilter
      map.magFilter=THREE.LinearFilter
      map.colorSpace=THREE.SRGBColorSpace
      map.needsUpdate=true
      roof.map=map
    }
    const uv=geo.getAttribute('uv'),normal=geo.getAttribute('normal')
    for(let i=0;i<uv.count;i++) if(normal.getY(i)>.9) uv.setXY(i,uv.getX(i)*w/6,uv.getY(i)*d/6)
    const mesh = new THREE.Mesh(geo, round ? [facade, roof, roof] : [facade, facade, roof, roof, facade, facade])
    mesh.position.set(x, y, z)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }

  private applyWeather(dayElev = 0.75): void {
    const pal = skyPalette(this.weather)
    const look = weatherLook(this.weather)
    const sd = this.sunDir ?? new THREE.Vector3(0.62, 0.56, 0.55).normalize()
    const skyMat = this.sky.material as THREE.ShaderMaterial | THREE.MeshBasicMaterial
    if ('uniforms' in skyMat && skyMat.uniforms?.uTop) {
      skyMat.uniforms.uTop.value.setHex(pal.top)
      skyMat.uniforms.uMid.value.setHex(pal.mid)
      skyMat.uniforms.uHorizon.value.setHex(pal.horizon)
      skyMat.uniforms.uSunColor.value.setHex(pal.sunColor)
      skyMat.uniforms.uSunDir.value.copy(sd)
      skyMat.uniforms.uSunIntensity.value = pal.sunIntensity
      skyMat.uniforms.uCloudOpacity.value = pal.cloudOpacity
      skyMat.uniforms.uNight.value = pal.night ? 1.0 : 0.0
    } else {
      const basic = skyMat as THREE.MeshBasicMaterial
      const map = skyTexture(look.top, look.horizon)
      if (basic.map !== map) {
        basic.map = map
        basic.needsUpdate = true
      }
    }
    const near = this.weather === 'fog' ? 40 : this.weather === 'rain' ? 140 : this.fogNear
    const far = this.weather === 'fog' ? 560 : this.weather === 'rain' ? 1500 : this.fogFar
    const fog = this.scene.fog as THREE.Fog | null
    if (!fog || fog.near !== near || fog.far !== far || fog.color.getHex() !== pal.fog) this.scene.fog = new THREE.Fog(pal.fog, near, far)
    if (!(this.scene.background instanceof THREE.Color)) this.scene.background = new THREE.Color(pal.horizon)
    else this.scene.background.setHex(pal.horizon)
    const night = this.weather === 'night'
    if (this.envCache) {
      this.scene.environment = this.envCache.get(this.weather, sd)
      this.scene.environmentIntensity = night ? 0.65 : this.weather === 'rain' ? 0.95 : this.weather === 'overcast' ? 0.85 : 1.05
    }
    const sunScale = night ? 0.2 : this.weather === 'overcast' || this.weather === 'rain' ? 0.28 : this.weather === 'fog' ? 0.18 : this.weather === 'cloudy' ? 0.68 : 1.0
    this.sun.intensity = (0.75 + Math.max(dayElev, night ? 0.1 : 0.42) * 2.55) * sunScale
    this.sun.color.setHex(night ? 0x9bb8e8 : this.weather === 'rain' ? 0xcfd6dc : this.weather === 'sunny' ? 0xfff0d2 : 0xfff4e0)
    this.hemi.intensity = night ? 0.52 : this.weather === 'overcast' ? 0.92 : this.weather === 'cloudy' ? 0.78 : 0.62
    this.hemi.color.setHex(night ? 0x4d6b99 : this.weather === 'sunny' ? 0x9bc4f0 : pal.top)
    this.hemi.groundColor.setHex(night ? 0x161922 : pal.groundBounce)
    this.rain.visible = this.weather === 'rain'
    if (this.backdropMat) this.backdropMat.emissiveIntensity = night ? 0.14 : 0
    if (this.waterMat?.uniforms?.uSunDir) {
      this.waterMat.uniforms.uSunDir.value.copy(sd)
      this.waterMat.uniforms.uSunColor.value.setHex(pal.sunColor)
      this.waterMat.uniforms.uSkyTop.value.setHex(pal.top)
      this.waterMat.uniforms.uSkyHorizon.value.setHex(pal.horizon)
      this.waterMat.uniforms.uFogColor.value.setHex(pal.fog)
      this.waterMat.uniforms.uFogNear.value = near
      this.waterMat.uniforms.uFogFar.value = far
      this.waterMat.uniforms.uNight.value = night ? 1.0 : 0.0
    }
    const asphalt = this.shared.get('asphalt') as THREE.MeshStandardMaterial | undefined
    if (asphalt) {
      asphalt.roughness = this.weather === 'rain' ? 0.16 : 0.92
      asphalt.metalness = this.weather === 'rain' ? 0.22 : 0.02
      asphalt.envMapIntensity = this.weather === 'rain' ? 1.35 : 0.55
      asphalt.color.set(this.weather === 'rain' ? 0x6f7985 : 0xffffff)
    }
    for (const [key, mat] of this.shared) {
      if (key === 'curb-stone' || key === 'park-gravel' || key === 'lamp-head') {
        const light = mat as THREE.MeshStandardMaterial
        light.emissive.set(key === 'curb-stone' ? 0x6b8aa0 : 0xffcf88)
        light.emissiveIntensity = night ? (key === 'lamp-head' ? 2 : key === 'curb-stone' ? 0.06 : 0.05) : 0
      }
      if (!key.startsWith('facade-')) continue
      const win = mat as THREE.MeshStandardMaterial
      win.emissiveIntensity = night ? (key.includes('masonry') ? .65 : 1.2) : 0.08
    }
  }

  private stepRain(dt: number): void {
    this.rainPhase = (this.rainPhase + dt * 0.55) % 1
    this.rain.position.set(0, 0, 0)
    const pos = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute
    const arr = pos.array as Float32Array
    const count = arr.length / 6
    const fwd = rainFwd
    this.camera.getWorldDirection(fwd)
    fwd.y = 0
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1)
    fwd.normalize()
    const right = rainRight.crossVectors(fwd, rainUp).normalize()
    const origin = this.camera.position
    for (let i = 0; i < count; i++) {
      const rx = rainUnit(i, 1) * 56 - 28
      const ahead = 7 + rainUnit(i, 2) * 52
      const ry = ((rainUnit(i, 3) + this.rainPhase) % 1) * 34 - 10
      const x = origin.x + right.x * rx + fwd.x * ahead
      const z = origin.z + right.z * rx + fwd.z * ahead
      const y = origin.y + ry
      const o = i * 6
      arr[o] = x
      arr[o + 1] = y
      arr[o + 2] = z
      arr[o + 3] = x - 0.55
      arr[o + 4] = y - 1.7
      arr[o + 5] = z - 0.28
    }
    pos.needsUpdate = true
  }

  private addStreetTrees(points: Pt[], width: number): void {
    const length = pathLength(points)
    if (length < 80 || length > 1800) return
    const count = Math.floor(length / 9)
    for (let i = 1; i < count; i++) {
      const t = i / count
      const p = pointAlong(points, t)
      const q = pointAlong(points, Math.min(0.998, t + 0.015))
      const dx = q.x - p.x
      const dz = q.z - p.z
      const len = Math.hypot(dx, dz) || 1
      const nx = -dz / len
      const nz = dx / len
      for (const side of [1, -1]) {
        this.plantTree(this.root, p.x + nx * side * (width / 2 + 1.35), p.z + nz * side * (width / 2 + 1.35), 1.1, [0, 2, 3][Math.floor(Math.abs(points[0].x + points[0].z)) % 3])
      }
    }
  }

  private skinMat(skin: 'glass' | 'glass-bronze' | 'glass-green' | 'masonry' | 'industry' | 'logistics' | 'crown'): THREE.Material {
    if (skin === 'glass' || skin === 'glass-bronze' || skin === 'glass-green' || skin === 'masonry') return this.facadeMat(skin)
    if (skin === 'industry') return this.mat('factory', 0x8e979c, 0.55)
    if (skin === 'logistics') return this.mat('logistics', 0xb7c0c6, 0.48)
    // 设备层 / 屋顶机房：浅灰金属混凝土，避免整顶「黑盖」
    const crown = this.mat('crown', 0xb0b8c0, 0.58)
    crown.metalness = 0.28
    return crown
  }

  private urbanMat(): THREE.MeshStandardMaterial {
    const key = 'urban-pave'
    let mat = this.shared.get(key) as THREE.MeshStandardMaterial | undefined
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.02, map: paveTexture() })
      this.shared.set(key, mat)
    }
    return mat
  }

  private asphaltMat(): THREE.MeshStandardMaterial {
    const key = 'asphalt'
    let mat = this.shared.get(key) as THREE.MeshStandardMaterial | undefined
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.02, map: asphaltTexture() })
      this.shared.set(key, mat)
    }
    return mat
  }

  private facadeMat(kind: 'glass' | 'glass-bronze' | 'glass-green' | 'masonry'): THREE.MeshStandardMaterial {
    const key = 'facade-' + kind
    let mat = this.shared.get(key) as THREE.MeshStandardMaterial | undefined
    if (!mat) {
      const map = facadeTexture(kind)
      const roughnessMap = facadeRoughnessTexture(kind)
      const glass = kind !== 'masonry'
      mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: glass ? 0.44 : 0.05,
        roughness: 1.0,
        roughnessMap,
        envMapIntensity: glass ? 1.5 : 0.7,
        bumpMap: map,
        bumpScale: glass ? 0.045 : 0.14,
        map,
        emissive: glass ? 0xdbeaf5 : 0xffe6cc,
        emissiveMap: facadeTexture(kind, true),
        emissiveIntensity: 0.08,
      })
      this.shared.set(key, mat)
    }
    return mat
  }

  private mat(id: string, color: number, roughness: number): THREE.MeshStandardMaterial {
    let mat = this.shared.get(id) as THREE.MeshStandardMaterial | undefined
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness, metalness: roughness < 0.5 ? 0.45 : 0.04 })
      this.shared.set(id, mat)
    }
    return mat
  }

  private clear(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child)
      child.traverse((node) => {
        const mesh = node as THREE.Mesh
        if (mesh.userData?.polyforkShared) return
        if (!mesh.userData?.treeTemplate) mesh.geometry?.dispose()
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose()
      })
    }
  }

  private async ensurePolyfork(): Promise<void> {
    if (this.polyfork) return
    try {
      this.polyfork = await loadPolyforkTemplates()
      if (this.polyforkCity) this.decoratePolyfork(this.polyforkCity)
    } catch (err) {
      console.warn('Polyfork accents failed to load', err)
    }
  }

  private decoratePolyfork(city: City): void {
    if (!this.polyfork) {
      void this.ensurePolyfork()
      return
    }
    for (const child of [...this.root.children]) {
      if (child.userData.polyforkAccent) this.root.remove(child)
    }
    addPolyforkAccents(this.root, city, this.polyfork)
  }
}

type Massing = 'slab' | 'point' | 'step' | 'twin' | 'round' | 'angle'

function massingOf(name: string, group: string, height: number): Massing {
  if ((group !== 'office' && group !== 'home') || height < 28) return 'slab'
  const forms: Massing[] = ['slab', 'point', 'step', 'twin', 'round', 'angle']
  let h = 2166136261
  for (const ch of name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return forms[(h >>> 0) % forms.length]
}

export function platesFor(form: Massing, s: { index: number; length: number; width: number; use: string }): { length: number; width: number; x: number; z: number; round: boolean }[] {
  const tower = s.use === '标准层' || s.use === '住宅' || s.use === '设备层'
  if (form === 'twin' && tower) {
    const w = s.length * 0.36
    return [
      { length: w, width: s.width * 0.78, x: -s.length * 0.24, z: s.width * 0.08, round: false },
      { length: w, width: s.width * 0.62, x: s.length * 0.24, z: -s.width * 0.16, round: false },
    ]
  }
  if (form === 'round' && tower) {
    const d = Math.min(s.length, s.width) * 0.8
    return [{ length: d, width: d, x: 0, z: 0, round: true }]
  }
  if (form === 'point' && tower) {
    const d = Math.min(s.length, s.width) * 0.86
    return [{ length: d, width: d * 0.86, x: 0, z: 0, round: false }]
  }
  if (form === 'step' && tower) {
    const n = Math.floor((s.index - 1) / 3)
    const k = Math.max(0.4, 1 - n * 0.11)
    const wid = s.width * Math.max(0.46, 1 - n * 0.08)
    return [{ length: s.length * k, width: wid, x: 0, z: -(s.width - wid) / 2, round: false }]
  }
  if (form === 'angle' && tower) {
    return [
      { length: s.length * 0.92, width: s.width * 0.4, x: 0, z: -s.width * 0.28, round: false },
      { length: s.length * 0.4, width: s.width * 0.78, x: -s.length * 0.26, z: s.width * 0.08, round: false },
    ]
  }
  return [{ length: s.length, width: s.width, x: 0, z: 0, round: false }]
}

function weatherLook(id: WeatherId): { top: string; horizon: string; fog: number } {
  if (id === 'night') return { top: '#070d18', horizon: '#243456', fog: 0x10182a }
  if (id === 'rain') return { top: '#5c6a76', horizon: '#a3b0b8', fog: 0x8e9aa3 }
  if (id === 'overcast') return { top: '#8d98a2', horizon: '#c9d2d8', fog: 0xb7c2c8 }
  if (id === 'cloudy') return { top: '#6f9ec4', horizon: '#d7e6f2', fog: 0xc5d5e2 }
  if (id === 'fog') return { top: '#d7dfdb', horizon: '#eef3f0', fog: 0xdfe6e2 }
  return { top: '#2f86d6', horizon: '#d4eefc', fog: 0xc5e4f6 }
}

const skyCache = new Map<string, THREE.CanvasTexture>()

function skyTexture(top: string, horizon: string): THREE.CanvasTexture {
  const key = top + '|' + horizon
  const cached = skyCache.get(key)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const grd = ctx.createLinearGradient(0, 0, 0, 256)
  grd.addColorStop(0, top)
  grd.addColorStop(0.62, top)
  grd.addColorStop(1, horizon)
  ctx.fillStyle = grd
  ctx.fillRect(0, 0, 4, 256)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  skyCache.set(key, tex)
  return tex
}

const rainFwd = new THREE.Vector3()
const rainRight = new THREE.Vector3()
const rainUp = new THREE.Vector3(0, 1, 0)

function rainUnit(i: number, salt: number): number {
  let h = Math.imul(i + salt * 4099, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h >>> 0) / 4294967296
}

function makeRain(): THREE.LineSegments {
  const count = 1100
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3))
  const mat = new THREE.LineBasicMaterial({ color: 0xd5e4ee, transparent: true, opacity: 0.5, depthWrite: false })
  const lines = new THREE.LineSegments(geo, mat)
  lines.frustumCulled = false
  lines.raycast = () => {}
  return lines
}

function zoneColor(id: string): number {
  if (id === 'zone-industry') return 0xc47b4a
  if (id === 'zone-logistics') return 0x6f8ea8
  if (id === 'zone-office') return 0xd6b25e
  if (id === 'zone-commerce') return 0xd07a8a
  if (id === 'zone-eco') return 0x7dcea0
  return 0x8fb0c4
}

function focalFov(mm: number): number {
  return (2 * Math.atan(12 / mm) * 180) / Math.PI
}

/** BoxGeometry 默认一段：面序 +x -x +y -y +z -z，每面 4 个顶点。一格对应 3.6 m × 4 m。 */
function scalePlaneUvs(geo: THREE.BufferGeometry, width: number, depth: number, tile: number): void {
  const uv = geo.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (width / tile), uv.getY(i) * (depth / tile))
  uv.needsUpdate = true
}

function paveTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#c9c0b4'
  ctx.fillRect(0, 0, 64, 64)
  ctx.fillStyle = '#b7aea2'
  ctx.fillRect(0, 0, 64, 2)
  ctx.fillRect(0, 0, 2, 64)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  return tex
}

function facadeTexture(kind: 'glass' | 'glass-bronze' | 'glass-green' | 'masonry', lights = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 640
  const ctx = canvas.getContext('2d')!
  paintFacadeAtlas(ctx,kind,lights,()=>{if(kind==='masonry') paintMasonry(ctx);else paintCurtain(ctx,kind)})
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.anisotropy = 8
  return tex
}

function facadeRoughnessTexture(kind: 'glass' | 'glass-bronze' | 'glass-green' | 'masonry'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 640
  const ctx = canvas.getContext('2d')!
  paintFacadeRoughness(ctx, kind)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.anisotropy = 8
  return tex
}

function paintMasonry(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#ddd2c4'
  ctx.fillRect(0, 0, 256, 320)
  const brick = ['#cbbba8', '#bfa995', '#d5c6b4', '#c5b4a1']
  for (let row = 0; row < 16; row++) {
    const y = row * 20
    ctx.fillStyle = '#ece5dc'
    ctx.fillRect(0, y, 256, 2)
    const shift = row % 2 === 0 ? 0 : 32
    for (let x = -64; x < 256; x += 64) {
      ctx.fillStyle = brick[Math.abs(row * 3 + Math.floor(x / 32)) % 4]
      ctx.fillRect(x + shift + 2, y + 2, 60, 16)
    }
  }
  // Subtle slab-edge ambient occlusion band
  ctx.fillStyle = 'rgba(38,34,30,0.12)'
  ctx.fillRect(0, 0, 256, 10)
  // Recessed stone surround & deep window reveal
  ctx.fillStyle = '#eae3d9'
  ctx.fillRect(46, 28, 164, 228)
  ctx.fillStyle = '#26323a'
  ctx.fillRect(58, 42, 140, 196)
  // Upper panes catch sky tint, lower panes show deeper interior
  const winGrd = ctx.createLinearGradient(0, 50, 0, 226)
  winGrd.addColorStop(0, '#c2d8e6')
  winGrd.addColorStop(0.45, '#7e9eae')
  winGrd.addColorStop(1, '#4c6573')
  ctx.fillStyle = winGrd
  ctx.fillRect(66, 50, 56, 82)
  ctx.fillRect(134, 50, 56, 82)
  ctx.fillRect(66, 142, 56, 84)
  ctx.fillRect(134, 142, 56, 84)
  // Subtle interior blinds & reveal shadow at top of panes
  ctx.fillStyle = 'rgba(20,28,34,0.28)'
  ctx.fillRect(66, 50, 56, 14)
  ctx.fillRect(134, 50, 56, 14)
  ctx.fillStyle = 'rgba(245,240,230,0.22)'
  ctx.fillRect(70, 68, 18, 60)
  ctx.fillStyle = '#f2ede6'
  ctx.fillRect(54, 236, 148, 8)
  ctx.fillStyle = '#a89683'
  ctx.fillRect(36, 252, 184, 10)
  ctx.fillStyle = '#cfc5b8'
  for (let i = 0; i < 9; i++) ctx.fillRect(48 + i * 18, 266, 2, 18)
}

function paintCurtain(ctx: CanvasRenderingContext2D, kind: 'glass' | 'glass-bronze' | 'glass-green'): void {
  const tone = kind === 'glass-bronze'
    ? { hi: '#d9cfc4', mid: '#9e8a78', lo: '#594b41', frame: '#d6cfc7', spandrel: '#47413c' }
    : kind === 'glass-green'
      ? { hi: '#cfe4de', mid: '#719b93', lo: '#3d5e59', frame: '#cfd9d6', spandrel: '#3a4a48' }
      : { hi: '#d6e6f2', mid: '#84a8be', lo: '#48687d', frame: '#d4dde4', spandrel: '#46545e' }
  ctx.fillStyle = tone.frame
  ctx.fillRect(0, 0, 256, 320)
  // Architectural spandrel panel + crisp shadow groove
  ctx.fillStyle = tone.spandrel
  ctx.fillRect(4, 288, 248, 28)
  ctx.fillStyle = 'rgba(255,255,255,0.25)'
  ctx.fillRect(4, 286, 248, 3)
  ctx.fillStyle = 'rgba(12,18,24,0.35)'
  ctx.fillRect(4, 289, 248, 4)
  const grd = ctx.createLinearGradient(0, 8, 20, 280)
  grd.addColorStop(0, tone.hi)
  grd.addColorStop(0.52, tone.mid)
  grd.addColorStop(1, tone.lo)
  ctx.fillStyle = grd
  ctx.fillRect(12, 10, 110, 274)
  ctx.fillRect(134, 10, 110, 274)
  // Interior ceiling slab shadow & recessed depth behind glass
  ctx.fillStyle = 'rgba(15,24,32,0.28)'
  ctx.fillRect(12, 10, 110, 26)
  ctx.fillRect(134, 10, 110, 26)
  ctx.fillStyle = 'rgba(18,26,34,0.18)'
  ctx.fillRect(74, 36, 38, 92)
  ctx.fillRect(166, 148, 52, 86)
  // Crisp diagonal sky-reflection sheen
  ctx.fillStyle = 'rgba(255,255,255,0.24)'
  ctx.fillRect(22, 24, 16, 210)
  ctx.fillRect(148, 30, 10, 180)
  // Aluminum mullions & transom with shadow reveal
  ctx.fillStyle = tone.frame
  ctx.fillRect(118, 6, 14, 282)
  ctx.fillRect(8, 146, 240, 8)
  ctx.fillStyle = 'rgba(16,22,28,0.28)'
  ctx.fillRect(116, 10, 2, 274)
  ctx.fillRect(132, 10, 2, 274)
  ctx.fillRect(12, 154, 232, 3)
}

function asphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#363b42'
  ctx.fillRect(0, 0, 128, 128)
  // Subtle tire-wear wheel tracks along roadway
  ctx.fillStyle = 'rgba(20,23,28,0.22)'
  ctx.fillRect(0, 22, 128, 16)
  ctx.fillRect(0, 88, 128, 16)
  for (let i = 0; i < 1100; i++) {
    const g = 42 + ((i * 17) % 30)
    ctx.fillStyle = `rgb(${g},${g + 1},${g + 3})`
    ctx.fillRect((i * 13) % 128, (i * 29) % 128, (i % 3) + 1, 1)
  }
  ctx.fillStyle = 'rgba(16,18,22,0.38)'
  ctx.fillRect(0, 63, 128, 2)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.anisotropy = 4
  return tex
}

function roadColor(id: string): number {
  if (id === 'express' || id === 'elevated') return 0x2c3138
  if (id === 'walk') return 0xcbbfa8
  if (id === 'bridge' || id === 'sea-approach') return 0x8e969c
  if (id === 'waterfront') return 0x3e4650
  return 0x3a3f46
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
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k }
    }
    left -= seg
  }
  return pts[pts.length - 1]
}
