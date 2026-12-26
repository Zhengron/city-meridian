import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createCbd } from '../src/cbd.ts'
import { createSeed } from '../src/seed.ts'
import {
  buildHorizonBackdrop,
  createApronTexture,
  createSkyMaterial,
  createWaterMaterial,
  skyPalette,
} from '../src/environment.ts'
import { paintFacadeRoughness } from '../src/city-appearance.ts'

test('skyPalette covers all weather presets with valid colors and night flag', () => {
  for (const wx of ['sunny', 'cloudy', 'overcast', 'rain', 'fog', 'night'] as const) {
    const pal = skyPalette(wx)
    assert.equal(pal.night, wx === 'night')
    assert.ok(pal.top >= 0 && pal.horizon >= 0 && pal.fog >= 0)
    assert.ok(pal.cloudOpacity >= 0 && pal.cloudOpacity <= 1)
  }
})

test('shader sky, water, and apron textures initialize cleanly', () => {
  const sky = createSkyMaterial()
  assert.ok(sky.uniforms.uTop && sky.uniforms.uSunDir && sky.uniforms.uCloudOpacity)
  const water = createWaterMaterial()
  assert.ok(water.uniforms.uTime && water.uniforms.uSunDir && water.uniforms.uFogNear)
  const apron = createApronTexture()
  assert.equal(apron.image.data.length, 256 * 256 * 4)
  sky.dispose()
  water.dispose()
  apron.dispose()
})

test('horizon backdrop adds non-pickable distant context outside active city bounds', () => {
  for (const city of [createCbd(), createSeed()]) {
    let capturedMat: THREE.MeshStandardMaterial | null = null
    const backdrop = buildHorizonBackdrop(city, (mat) => {
      capturedMat = mat
    })
    assert.ok(backdrop.children.length === 2)
    assert.ok(capturedMat !== null)
    const instanced = backdrop.children[0] as THREE.InstancedMesh
    assert.ok(instanced instanceof THREE.InstancedMesh)
    assert.ok(instanced.count > 100)
    assert.equal(instanced.castShadow, false)
    for (const child of backdrop.children) {
      const m = child as THREE.Mesh
      m.geometry.dispose()
      if (!Array.isArray(m.material)) m.material.dispose()
      if (m instanceof THREE.InstancedMesh) m.dispose()
    }
  }
  const empty = buildHorizonBackdrop({ ...createCbd(), roads: [], objects: [] })
  assert.equal(empty.children.length, 0)
})

test('paintFacadeRoughness separates glossy glass from matte masonry deterministically', () => {
  for (const kind of ['glass', 'glass-bronze', 'glass-green', 'masonry'] as const) {
    const fills: string[] = []
    const ctx = {
      fillStyle: '',
      save() {},
      restore() {},
      translate() {},
      scale() {},
      fillRect() {
        fills.push(this.fillStyle)
      },
    }
    paintFacadeRoughness(ctx as any, kind)
    assert.ok(fills.length >= 48)
    assert.ok(new Set(fills).size >= 3)
  }
})
