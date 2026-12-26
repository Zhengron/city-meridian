import * as THREE from 'three'
import { plantRandom } from './planting'
import { WORLD_D, WORLD_W } from './city'
import type { City } from './types'
import type { WeatherId } from './view'

export interface SkyPalette {
  top: number
  mid: number
  horizon: number
  fog: number
  sunColor: number
  sunIntensity: number
  cloudOpacity: number
  groundBounce: number
  night: boolean
}

export function skyPalette(id: WeatherId): SkyPalette {
  if (id === 'night') {
    return {
      top: 0x060c18,
      mid: 0x101c33,
      horizon: 0x1f2d47,
      fog: 0x121c30,
      sunColor: 0x9bb8e8,
      sunIntensity: 0.16,
      cloudOpacity: 0.08,
      groundBounce: 0x151821,
      night: true,
    }
  }
  if (id === 'rain') {
    return {
      top: 0x4b5866,
      mid: 0x73818e,
      horizon: 0x9aa6b0,
      fog: 0x8b97a1,
      sunColor: 0xcbd5de,
      sunIntensity: 0.1,
      cloudOpacity: 0.65,
      groundBounce: 0x454d54,
      night: false,
    }
  }
  if (id === 'overcast') {
    return {
      top: 0x7d8a96,
      mid: 0xaab5be,
      horizon: 0xc9d2d8,
      fog: 0xb9c4cb,
      sunColor: 0xe6ecf0,
      sunIntensity: 0.18,
      cloudOpacity: 0.58,
      groundBounce: 0x6c7275,
      night: false,
    }
  }
  if (id === 'cloudy') {
    return {
      top: 0x4e84ba,
      mid: 0x97bddc,
      horizon: 0xd6e5f0,
      fog: 0xc4d6e3,
      sunColor: 0xfff1d6,
      sunIntensity: 0.6,
      cloudOpacity: 0.42,
      groundBounce: 0x787d76,
      night: false,
    }
  }
  if (id === 'fog') {
    return {
      top: 0xc2cecb,
      mid: 0xd8e0dd,
      horizon: 0xe9eeec,
      fog: 0xdde4e1,
      sunColor: 0xf4f2e8,
      sunIntensity: 0.15,
      cloudOpacity: 0.3,
      groundBounce: 0x8f948e,
      night: false,
    }
  }
  return {
    top: 0x2467b8,
    mid: 0x6ea9dc,
    horizon: 0xdcebf7,
    fog: 0xc9dff0,
    sunColor: 0xfff2d6,
    sunIntensity: 1.0,
    cloudOpacity: 0.22,
    groundBounce: 0x7a766a,
    night: false,
  }
}

/**
 * Procedural atmospheric sky dome with Rayleigh-like vertical gradient,
 * Mie solar scattering glow, and soft high-altitude cloud wisps.
 */
export function createSkyMaterial(): THREE.ShaderMaterial {
  const pal = skyPalette('sunny')
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(pal.top) },
      uMid: { value: new THREE.Color(pal.mid) },
      uHorizon: { value: new THREE.Color(pal.horizon) },
      uSunColor: { value: new THREE.Color(pal.sunColor) },
      uSunDir: { value: new THREE.Vector3(0.55, 0.5, 0.35).normalize() },
      uSunIntensity: { value: pal.sunIntensity },
      uCloudOpacity: { value: pal.cloudOpacity },
      uNight: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uSunIntensity;
      uniform float uCloudOpacity;
      uniform float uNight;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.07;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
        col = mix(col, uTop, smoothstep(0.18, 0.85, h));

        // Subtle warm horizon haze band
        float horizonBand = pow(1.0 - h, 6.0);
        col = mix(col, uHorizon * (uNight > 0.5 ? 1.15 : 1.03), horizonBand * 0.55);

        // Solar / lunar Mie scattering halo & crisp disc
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float mie = pow(sunDot, 8.0) * 0.28 + pow(sunDot, 64.0) * 0.45;
        float disc = smoothstep(0.9985, 0.9996, sunDot) * 2.2;
        col += uSunColor * (mie + disc) * uSunIntensity;

        // High-altitude procedural cloud wisps
        if (dir.y > 0.03 && uCloudOpacity > 0.01) {
          vec2 uv = dir.xz / (dir.y + 0.14) * 1.15;
          float n = fbm(uv + vec2(1.7, -0.8));
          float cloud = smoothstep(0.46, 0.78, n) * smoothstep(0.03, 0.22, dir.y);
          vec3 cloudCol = mix(uHorizon * 1.06, vec3(1.0, 0.99, 0.97), 0.55);
          cloudCol += uSunColor * pow(sunDot, 6.0) * 0.22 * uSunIntensity;
          if (uNight > 0.5) cloudCol = uMid * 1.25;
          col = mix(col, cloudCol, cloud * uCloudOpacity);
        }

        // Below horizon blends smoothly into fog color
        if (dir.y < 0.0) {
          col = mix(uHorizon, uHorizon * 0.78, clamp(-dir.y * 4.0, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
}

/**
 * Generates a cached PMREM environment map for physically-based glass & metal reflections.
 */
export class EnvironmentCache {
  private pmrem: THREE.PMREMGenerator
  private cache = new Map<WeatherId, THREE.WebGLRenderTarget>()

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer)
    this.pmrem.compileEquirectangularShader()
  }

  get(weather: WeatherId, sunDir: THREE.Vector3): THREE.Texture {
    const existing = this.cache.get(weather)
    if (existing) return existing.texture
    const pal = skyPalette(weather)
    const envScene = new THREE.Scene()
    const domeMat = createSkyMaterial()
    domeMat.uniforms.uTop.value.setHex(pal.top)
    domeMat.uniforms.uMid.value.setHex(pal.mid)
    domeMat.uniforms.uHorizon.value.setHex(pal.horizon)
    domeMat.uniforms.uSunColor.value.setHex(pal.sunColor)
    domeMat.uniforms.uSunDir.value.copy(sunDir).normalize()
    domeMat.uniforms.uSunIntensity.value = pal.sunIntensity
    domeMat.uniforms.uCloudOpacity.value = pal.cloudOpacity
    domeMat.uniforms.uNight.value = pal.night ? 1.0 : 0.0

    const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), domeMat)
    envScene.add(dome)

    // Lower hemisphere ground & urban bounce so vertical glass reflects city horizon instead of void
    const groundMat = new THREE.MeshBasicMaterial({ color: pal.groundBounce, side: THREE.BackSide })
    const ground = new THREE.Mesh(
      new THREE.SphereGeometry(39, 24, 12, 0, Math.PI * 2, Math.PI * 0.51, Math.PI * 0.49),
      groundMat,
    )
    envScene.add(ground)

    // Bright HDR-like specular sun card for crisp glints on architectural glass & water
    const sunCardMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(pal.sunColor).multiplyScalar(pal.night ? 0.6 : 2.5 + pal.sunIntensity * 3.5),
    })
    const sunCard = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 8), sunCardMat)
    sunCard.position.copy(sunDir).normalize().multiplyScalar(32)
    envScene.add(sunCard)

    // Warm city-horizon bounce ring at night so glass towers catch subtle urban glow
    let ringMesh: THREE.Mesh | null = null
    if (pal.night) {
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x3b4963, side: THREE.BackSide })
      ringMesh = new THREE.Mesh(new THREE.CylinderGeometry(38, 38, 6, 24, 1, true), ringMat)
      ringMesh.position.y = 1.5
      envScene.add(ringMesh)
    }

    const rt = this.pmrem.fromScene(envScene, 0.035)
    dome.geometry.dispose()
    domeMat.dispose()
    ground.geometry.dispose()
    groundMat.dispose()
    sunCard.geometry.dispose()
    sunCardMat.dispose()
    if (ringMesh) {
      ringMesh.geometry.dispose()
      ;(ringMesh.material as THREE.Material).dispose()
    }
    this.cache.set(weather, rt)
    return rt.texture
  }

  dispose(): void {
    for (const rt of this.cache.values()) rt.dispose()
    this.cache.clear()
    this.pmrem.dispose()
  }
}

/**
 * Physically-inspired animated water shader with Fresnel sky reflection,
 * multi-layer wave ripples, sun specular shimmer, and distance fog.
 */
export function createWaterMaterial(): THREE.ShaderMaterial {
  const pal = skyPalette('sunny')
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.5, 0.35).normalize() },
      uSunColor: { value: new THREE.Color(pal.sunColor) },
      uSkyTop: { value: new THREE.Color(pal.top) },
      uSkyHorizon: { value: new THREE.Color(pal.horizon) },
      uFogColor: { value: new THREE.Color(pal.fog) },
      uFogNear: { value: 1600.0 },
      uFogFar: { value: 5000.0 },
      uNight: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform float uNight;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz * 0.018;
        float t = uTime * 0.65;
        // Multi-directional wave slopes
        float w1 = sin(p.x * 2.1 + p.y * 1.4 + t);
        float w2 = cos(p.x * 3.7 - p.y * 2.9 - t * 1.25);
        float w3 = sin(p.x * 8.3 + p.y * 6.7 + t * 1.9) * 0.35;
        vec3 N = normalize(vec3((w1 + w3) * 0.055, 1.0, (w2 - w3) * 0.055));

        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotv = max(dot(N, V), 0.0);
        float fresnel = mix(0.06, 0.92, pow(1.0 - ndotv, 4.0));

        vec3 deepCol = mix(vec3(0.05, 0.18, 0.25), vec3(0.02, 0.05, 0.10), uNight);
        vec3 shallowCol = mix(vec3(0.11, 0.31, 0.38), vec3(0.04, 0.09, 0.16), uNight);
        vec3 waterBody = mix(deepCol, shallowCol, 0.5 + 0.25 * w1);

        vec3 R = reflect(-V, N);
        vec3 skyRefl = mix(uSkyHorizon, uSkyTop, clamp(R.y * 1.8, 0.0, 1.0));
        vec3 col = mix(waterBody, skyRefl, fresnel);

        // Sun specular shimmer
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 140.0) * (uNight > 0.5 ? 0.35 : 1.4);
        col += uSunColor * spec;

        // Linear fog blend matching scene.fog
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = smoothstep(uFogNear, uFogFar, dist);
        col = mix(col, uFogColor, fogFactor);

        gl_FragColor = vec4(col, 0.96);
      }
    `,
  })
}

/**
 * Generates a subtle large-scale suburban land/parcel texture for the surrounding apron
 * so the ground outside the CBD reads as real land fabric rather than a flat solid plane.
 */
export function createApronTexture(): THREE.DataTexture {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  const rand = plantRandom('meridian-apron-fabric')
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = x % 32
      const gy = y % 32
      const roadLine = gx === 0 || gy === 0
      const subGrid = gx === 16 || gy === 16
      const patch = Math.sin((x / size) * Math.PI * 6) * Math.cos((y / size) * Math.PI * 6)
      const grain = (rand() - 0.5) * 10
      let r = 114 + patch * 10 + grain
      let g = 122 + patch * 12 + grain
      let b = 104 + patch * 7 + grain
      if (roadLine) {
        r = 128 + grain * 0.4
        g = 130 + grain * 0.4
        b = 126 + grain * 0.4
      } else if (subGrid) {
        r = 118 + grain * 0.5
        g = 124 + grain * 0.5
        b = 112 + grain * 0.5
      }
      const o = (y * size + x) * 4
      data[o] = Math.max(0, Math.min(255, Math.round(r)))
      data[o + 1] = Math.max(0, Math.min(255, Math.round(g)))
      data[o + 2] = Math.max(0, Math.min(255, Math.round(b)))
      data[o + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(36, 30)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

/**
 * Adds distant low-detail urban context silhouettes and far coastal hills
 * around the active district so the city sits in a believable metropolis rather
 * than floating on an empty green plane. Uses 2 draw calls total, non-pickable.
 */
export function buildHorizonBackdrop(
  city: City,
  nightMaterialRef?: (mat: THREE.MeshStandardMaterial) => void,
): THREE.Group {
  const group = new THREE.Group()
  group.userData.backdrop = true

  // Compute active city footprint so distant silhouettes never overlap playable blocks
  const xs: number[] = []
  const zs: number[] = []
  for (const r of city.roads) {
    for (const p of r.points) {
      xs.push(p.x)
      zs.push(p.z)
    }
  }
  for (const o of city.objects) {
    xs.push(o.x - o.length / 2, o.x + o.length / 2)
    zs.push(o.z - o.width / 2, o.z + o.width / 2)
  }
  if (!xs.length) return group

  const minX = Math.min(...xs) - 180
  const maxX = Math.max(...xs) + 180
  const minZ = Math.min(...zs) - 180
  const maxZ = Math.max(...zs) + 220
  const cx = (minX + maxX) / 2
  const cz = (minZ + maxZ) / 2
  const oceanLine = WORLD_D - 1650

  // 1. Distant surrounding city blocks / mid-rises (1 InstancedMesh draw call)
  const rand = plantRandom('meridian-distant-city:' + city.name)
  const instances: { x: number; z: number; w: number; h: number; d: number; rot: number; tint: number }[] = []
  const ringSpan = 1900
  const maxBlocks = 560
  for (let i = 0; i < 2800 && instances.length < maxBlocks; i++) {
    const angle = rand() * Math.PI * 2
    const dist = 120 + Math.pow(rand(), 0.85) * ringSpan
    // Scatter well outside the active bounding rectangle so foreground stays clean
    const x = cx + Math.cos(angle) * ((maxX - minX) * 0.52 + dist)
    const z = cz + Math.sin(angle) * ((maxZ - minZ) * 0.52 + dist)
    if (x > minX && x < maxX && z > minZ && z < maxZ) continue
    if (z > oceanLine) continue
    // Keep a clear corridor for rivers if present
    if (city.rivers.length && Math.abs(x - 3980) < 220) continue
    const edgeDist = Math.hypot(
      Math.max(0, minX - x, x - maxX),
      Math.max(0, minZ - z, z - maxZ),
    )
    const falloff = Math.max(0.24, 1 - edgeDist / 1850)
    const w = 22 + rand() * 38
    const d = 18 + rand() * 32
    const isTower = rand() < 0.22 * falloff
    const h = isTower ? (36 + rand() * 62) * falloff : (10 + rand() * 22) * falloff
    const rot = Math.floor(rand() * 2) * (Math.PI / 2)
    instances.push({ x, z, w, h, d, rot, tint: rand() })
  }

  if (instances.length > 0) {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1)
    const blockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.08,
      emissive: 0xffe0a6,
      emissiveIntensity: 0.0,
    })
    nightMaterialRef?.(blockMat)
    const mesh = new THREE.InstancedMesh(boxGeo, blockMat, instances.length)
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.raycast = () => {}
    const dummy = new THREE.Object3D()
    const palette = [0x8b969e, 0x97a0a5, 0x828e97, 0x9ea09b, 0x8f9998, 0x7c8a94]
    const color = new THREE.Color()
    instances.forEach((b, i) => {
      dummy.position.set(b.x, b.h / 2, b.z)
      dummy.rotation.set(0, b.rot, 0)
      dummy.scale.set(b.w, b.h, b.d)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      color.setHex(palette[Math.floor(b.tint * palette.length) % palette.length])
      mesh.setColorAt(i, color)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    group.add(mesh)
  }

  // 2. Soft distant mountain / coastal ridge ring on the northern/inland horizon (1 draw call)
  const ridgeSegs = 72
  const ridgeGeo = new THREE.CylinderGeometry(4200, 4600, 1, ridgeSegs, 1, true)
  const pos = ridgeGeo.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    if (y > 0) {
      const a = Math.atan2(z, x)
      // Keep southern ocean horizon low/open while raising soft misty hills inland (north/west/east)
      const inland = Math.max(0, 1 - Math.max(0, Math.sin(a) * 1.35))
      const peak =
        (Math.sin(a * 5 + 0.7) * 0.5 + 0.5) * 210 +
        (Math.cos(a * 11 - 1.2) * 0.5 + 0.5) * 95 +
        (Math.sin(a * 23 + 2.4) * 0.5 + 0.5) * 35
      pos.setY(i, 12 + peak * inland)
    } else {
      pos.setY(i, -10)
    }
  }
  ridgeGeo.computeVertexNormals()
  const ridgeMat = new THREE.MeshStandardMaterial({
    color: 0x73858a,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.DoubleSide,
  })
  const ridge = new THREE.Mesh(ridgeGeo, ridgeMat)
  ridge.position.set(WORLD_W * 0.42, 0, WORLD_D * 0.42)
  ridge.raycast = () => {}
  group.add(ridge)

  return group
}
