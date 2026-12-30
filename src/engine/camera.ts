/**
 * 2D smooth-follow camera with trauma-based screen shake and hit-stop support.
 */
export class Camera2D {
  public x = 0;
  public y = 0;
  public zoom = 1;
  private trauma = 0;
  private hitStopTimer = 0;
  private shakeX = 0;
  private shakeY = 0;
  private shakeRot = 0;

  public snapTo(x: number, y: number, zoom = 1): void {
    this.x = x;
    this.y = y;
    this.zoom = zoom;
  }

  public follow(targetX: number, targetY: number, targetZoom: number, dt: number, stiffness = 7.5): void {
    const t = 1 - Math.exp(-stiffness * dt);
    this.x += (targetX - this.x) * t;
    this.y += (targetY - this.y) * t;
    this.zoom += (targetZoom - this.zoom) * (1 - Math.exp(-4.5 * dt));
  }

  public addShake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public triggerHitStop(seconds: number): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, seconds);
  }

  public update(dt: number): boolean {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this.updateShakeValues();
      return true; // Caller may pause physics slightly during impact freeze
    }
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    this.updateShakeValues();
    return false;
  }

  private updateShakeValues(): void {
    const power = this.trauma * this.trauma;
    this.shakeX = (Math.random() * 2 - 1) * power * 18;
    this.shakeY = (Math.random() * 2 - 1) * power * 18;
    this.shakeRot = (Math.random() * 2 - 1) * power * 0.025;
  }

  public applyTransform(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.save();
    ctx.translate(width / 2 + this.shakeX, height / 2 + this.shakeY);
    if (Math.abs(this.shakeRot) > 0.0001) {
      ctx.rotate(this.shakeRot);
    }
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }

  public restoreTransform(ctx: CanvasRenderingContext2D): void {
    ctx.restore();
  }

  public getShakeOffset(): { x: number; y: number } {
    return { x: this.shakeX, y: this.shakeY };
  }
}
