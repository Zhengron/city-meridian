import * as THREE from 'three'
import type { PickRange } from './picking'

/** Degenerate selected triangles without changing face indices or shared vertices. */
export class SelectionMask {
  private changed = new Map<THREE.BufferGeometry, THREE.BufferAttribute | null>()
  restore(): void {
    for(const [geometry,index] of this.changed) geometry.setIndex(index)
    this.changed.clear()
  }
  hide(meshes: THREE.Object3D[], id: string): void {
    this.restore()
    for(const object of meshes) {
      if(!(object instanceof THREE.Mesh)) continue
      const ranges=object.userData.pickRanges as PickRange[] | undefined
      if(!ranges?.some(range=>range.id===id)) continue
      const geometry=object.geometry as THREE.BufferGeometry
      const original=geometry.getIndex()
      const count=original?.count ?? geometry.getAttribute('position').count
      const indices=new Uint32Array(count)
      for(let i=0;i<count;i++) indices[i]=original ? original.getX(i) : i
      let start=0
      for(const range of ranges) {
        if(range.id===id) for(let face=start;face<range.end;face++) {
          const offset=face*3
          indices[offset+1]=indices[offset]
          indices[offset+2]=indices[offset]
        }
        start=range.end
      }
      this.changed.set(geometry,original)
      geometry.setIndex(new THREE.BufferAttribute(indices,1))
    }
  }
}
