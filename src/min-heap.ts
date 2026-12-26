/** Binary min-heap for Dijkstra's frontier; equal priorities need no stable order. */
export class MinHeap {
  private items: { i: number; d: number }[] = []
  get length(): number { return this.items.length }
  push(value: { i: number; d: number }): void {
    let index = this.items.length
    this.items.push(value)
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (this.items[parent].d <= value.d) break
      this.items[index] = this.items[parent]
      index = parent
    }
    this.items[index] = value
  }
  pop(): { i: number; d: number } | undefined {
    const first = this.items[0]
    const last = this.items.pop()
    if (!this.items.length) return first
    let index = 0
    while (index * 2 + 1 < this.items.length) {
      let child = index * 2 + 1
      if (child + 1 < this.items.length && this.items[child + 1].d < this.items[child].d) child++
      if (this.items[child].d >= last!.d) break
      this.items[index] = this.items[child]
      index = child
    }
    this.items[index] = last!
    return first
  }
}
