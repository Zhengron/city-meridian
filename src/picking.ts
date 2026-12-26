export interface PickRange { end: number; id: string; floor: number | null }
export function findPickRange(ranges: PickRange[], face: number): PickRange | undefined {
  if (!Number.isInteger(face) || face < 0) return undefined
  let lo = 0, hi = ranges.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (face < ranges[mid].end) hi = mid
    else lo = mid + 1
  }
  return ranges[lo]
}
