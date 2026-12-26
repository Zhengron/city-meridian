import type { Box3, Vector3 } from 'three'
/** Only sub-pixel facade relief is culled; building envelopes and plants remain. */
export function detailVisible(bounds: Box3, camera: Vector3): boolean {
  return bounds.distanceToPoint(camera) <= 350
}
