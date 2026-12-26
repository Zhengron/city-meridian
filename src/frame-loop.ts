export interface FrameHost {
  now(): number
  request(callback: (now: number) => void): number
  cancel(id: number): void
  timer(callback: () => void, delay: number): number
  clearTimer(id: number): void
  hidden(): boolean
}

/** Native vsync wins normally; a visible WebView may starve rAF despite a healthy GPU. */
export class FrameLoop {
  private active = false
  private raf: number | null = null
  private timeout: number | null = null
  private generation = 0
  constructor(private readonly draw: (now: number) => void, private readonly host: FrameHost) {}
  start(): void {
    if (this.active) return
    this.active = true
    this.schedule(this.host.now())
  }
  stop(): void {
    this.active = false
    this.cancelPending()
  }
  private cancelPending(): void {
    this.generation++
    if (this.raf !== null) this.host.cancel(this.raf)
    if (this.timeout !== null) this.host.clearTimer(this.timeout)
    this.raf = this.timeout = null
  }
  private schedule(last: number): void {
    const generation = this.generation
    const frame = (now: number) => {
      if (!this.active || generation !== this.generation) return
      this.cancelPending()
      // A background page never uses the timer fallback or performs drawing.
      if (!this.host.hidden()) this.draw(now)
      if (this.active) this.schedule(now)
    }
    this.raf = this.host.request(frame)
    if (!this.host.hidden()) {
      this.timeout = this.host.timer(() => frame(this.host.now()), Math.max(0, 1000 / 30 - (this.host.now() - last)))
    }
  }
}
