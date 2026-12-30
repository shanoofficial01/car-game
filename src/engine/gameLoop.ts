export type UpdateCallback = (dt: number) => void;
export type RenderCallback = (alpha: number) => void;

/**
 * Fixed-timestep game loop (60Hz logic) with clamped delta accumulation
 * so simulation stays deterministic across 60Hz, 120Hz, and laggy frames.
 */
export class GameLoop {
  public readonly fixedDt = 1 / 60;
  public readonly maxDt = 0.05;

  private rafId: number | null = null;
  private lastTime = 0;
  private accumulator = 0;
  private running = false;
  private onUpdate: UpdateCallback;
  private onRender: RenderCallback;

  constructor(onUpdate: UpdateCallback, onRender: RenderCallback) {
    this.onUpdate = onUpdate;
    this.onRender = onRender;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    const tick = (now: number) => {
      if (!this.running) return;
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0), this.maxDt);
      this.accumulator += dt;

      let steps = 0;
      while (this.accumulator >= this.fixedDt && steps < 4) {
        this.onUpdate(this.fixedDt);
        this.accumulator -= this.fixedDt;
        steps++;
      }

      const alpha = this.accumulator / this.fixedDt;
      this.onRender(alpha);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public isRunning(): boolean {
    return this.running;
  }
}
