// Adapted from THREEx.ProceduralCity's window variation and vertex-light gradient.
// Copyright (c) 2011 Jerome Etienne. MIT; see THIRD_PARTY_NOTICES.md.
import * as THREE from 'three'
import { plantRandom } from './planting'
export const FACADE_TILES = 4
export type FacadeKind = 'glass' | 'glass-bronze' | 'glass-green' | 'masonry'

/** A deterministic room atlas; never changes when selecting or rebuilding a building. */
export function facadeRooms(kind: FacadeKind) {
  const random=plantRandom(`facade-atlas:${kind}`)
  return Array.from({length:16},(_,i)=>({
    x:i%4, y:Math.floor(i/4), shade:.04+random()*.18,
    windows:Array.from({length:4},()=>({lit:random()>.46, warmth:random(), brightness:.45+random()*.5})),
  }))
}
export function paintFacadeAtlas(ctx: CanvasRenderingContext2D,kind:FacadeKind,lights:boolean,paintBay:()=>void):void {
  for(const room of facadeRooms(kind)) {
    ctx.save();ctx.translate(room.x*128,room.y*160);ctx.scale(.5,.5)
    if(lights) {
      ctx.fillStyle='#000000';ctx.fillRect(0,0,256,320)
      for(let i=0;i<4;i++) {
        const window=room.windows[i]
        if(!window.lit) continue
        const warm=kind==='masonry'||kind==='glass-bronze'||window.warmth>.65
        ctx.fillStyle=warm ? `rgba(255,209,146,${window.brightness})` : `rgba(166,220,245,${window.brightness})`
        if(kind==='masonry') ctx.fillRect(66+(i%2)*68,50+Math.floor(i/2)*92,56,82)
        else ctx.fillRect(12+(i%2)*122,10+Math.floor(i/2)*144,110,130)
      }
    } else {
      paintBay()
      ctx.fillStyle=`rgba(24,35,42,${room.shade})`
      if(kind==='masonry') ctx.fillRect(58,42,140,196)
      else {ctx.fillRect(12,10,110,274);ctx.fillRect(134,10,110,274)}
    }
    ctx.restore()
  }
}
/** PBR roughness atlas: glossy glass panes vs satin mullions and matte concrete/masonry. */
export function paintFacadeRoughness(ctx: CanvasRenderingContext2D, kind: FacadeKind): void {
  for (const room of facadeRooms(kind)) {
    ctx.save()
    ctx.translate(room.x * 128, room.y * 160)
    ctx.scale(0.5, 0.5)
    if (kind === 'masonry') {
      // Matte brick/limestone wall (~0.88 roughness)
      ctx.fillStyle = '#e0e0e0'
      ctx.fillRect(0, 0, 256, 320)
      // Slightly smoother window stone trim (~0.72)
      ctx.fillStyle = '#b8b8b8'
      ctx.fillRect(46, 28, 164, 228)
      // Glossy residential window glass (~0.14)
      ctx.fillStyle = '#242424'
      ctx.fillRect(66, 50, 56, 82)
      ctx.fillRect(134, 50, 56, 82)
      ctx.fillRect(66, 142, 56, 84)
      ctx.fillRect(134, 142, 56, 84)
    } else {
      // Brushed aluminum curtain-wall frame (~0.42)
      ctx.fillStyle = '#6b6b6b'
      ctx.fillRect(0, 0, 256, 320)
      // Satin/matte floor spandrel band (~0.62)
      ctx.fillStyle = '#9e9e9e'
      ctx.fillRect(4, 290, 248, 28)
      // Highly reflective architectural glass panes (~0.10-0.16 subtle per-room variation)
      const g = Math.round(24 + room.shade * 85)
      ctx.fillStyle = `rgb(${g},${g},${g})`
      ctx.fillRect(12, 10, 110, 274)
      ctx.fillRect(134, 10, 110, 274)
      // Mullion transom bar stays satin
      ctx.fillStyle = '#6b6b6b'
      ctx.fillRect(118, 6, 14, 282)
      ctx.fillRect(8, 146, 240, 8)
    }
    ctx.restore()
  }
}
/** Side UVs keep their physical bay/floor dimensions across the larger atlas. */
export function mapFacadeUvs(geo:THREE.BufferGeometry,w:number,h:number,d:number,y:number,seed:string,round:boolean):void {
  const uv=geo.getAttribute('uv'),normal=geo.getAttribute('normal')
  const random=plantRandom(seed)
  const ox=Math.floor(random()*4),oy=Math.floor(random()*4)
  for(let i=0;i<uv.count;i++) {
    if(Math.abs(normal.getY(i))>.5) continue
    const span=round ? Math.PI*Math.min(w,d) : Math.abs(normal.getX(i))>.5 ? d : w
    uv.setXY(i,(uv.getX(i)*span/3.6+ox)/4,(uv.getY(i)*h/4+(y-h/2)/4+oy)/4)
  }
  uv.needsUpdate=true
}
/** Baked canopy depth: no extra material, light, draw call, or per-frame work. */
export function bakeCanopyTint(geometry:THREE.BufferGeometry):void {
  const position=geometry.getAttribute('position')
  geometry.computeBoundingBox()
  const box=geometry.boundingBox!,height=box.max.y-box.min.y
  const colors=new Float32Array(position.count*3)
  for(let i=0;i<position.count;i++) {
    const t=height>0 ? (position.getY(i)-box.min.y)/height : .5
    const value=.64+.36*t
    colors.set([value*.96,value,value*.92],i*3)
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3))
}
