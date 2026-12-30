export type ParticleKind = 'smoke' | 'spark' | 'flame' | 'ring' | 'debris' | 'sweat' | 'star';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  sizeEnd: number;
  life: number;
  maxLife: number;
  color: string;
  alpha: number;
  drag: number;
  kind: ParticleKind;
  additive: boolean;
}

const MAX_PARTICLES = 500;

export class ParticleSystem {
  private particles: Particle[] = [];

  public clear(): void {
    this.particles.length = 0;
  }

  public spawn(p: Partial<Particle> & { x: number; y: number; color: string }): void {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    const maxLife = p.maxLife ?? 0.5;
    this.particles.push({
      x: p.x,
      y: p.y,
      vx: p.vx ?? 0,
      vy: p.vy ?? 0,
      size: p.size ?? 6,
      sizeEnd: p.sizeEnd ?? 0,
      life: maxLife,
      maxLife,
      color: p.color,
      alpha: p.alpha ?? 1,
      drag: p.drag ?? 0.94,
      kind: p.kind ?? 'spark',
      additive: p.additive ?? (p.kind === 'flame' || p.kind === 'spark' || p.kind === 'ring' || p.kind === 'star'),
    });
  }

  public burst(
    x: number,
    y: number,
    count: number,
    color: string,
    speedMin: number,
    speedMax: number,
    kind: ParticleKind = 'spark',
    size = 4,
    maxLife = 0.45
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      this.spawn({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        kind,
        size: size * (0.7 + Math.random() * 0.6),
        sizeEnd: kind === 'smoke' ? size * 2.4 : 0.5,
        maxLife: maxLife * (0.65 + Math.random() * 0.6),
        drag: kind === 'smoke' ? 0.92 : 0.9,
      });
    }
  }

  public ring(x: number, y: number, color: string, sizeStart = 10, sizeEnd = 68, maxLife = 0.32): void {
    this.spawn({
      x,
      y,
      color,
      kind: 'ring',
      size: sizeStart,
      sizeEnd,
      maxLife,
      drag: 1,
      alpha: 0.95,
      additive: true,
    });
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const damping = Math.pow(p.drag, dt * 60);
      p.vx *= damping;
      p.vy *= damping;
      if (p.kind === 'sweat' || p.kind === 'debris') {
        p.vy += 380 * dt;
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.particles.length === 0) return;
    ctx.save();
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const t = 1 - p.life / p.maxLife;
      const alpha = p.alpha * (1 - t);
      const size = p.size + (p.sizeEnd - p.size) * t;
      if (alpha <= 0.01 || size <= 0.2) continue;

      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = p.additive ? 'lighter' : 'source-over';

      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, 4 * (1 - t));
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'spark') {
        const len = Math.max(size, Math.hypot(p.vx, p.vy) * 0.035);
        const angle = Math.atan2(p.vy, p.vx);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.2, size * 0.55);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x - Math.cos(angle) * len, p.y - Math.sin(angle) * len);
        ctx.lineTo(p.x + Math.cos(angle) * len * 0.5, p.y + Math.sin(angle) * len * 0.5);
        ctx.stroke();
      } else if (p.kind === 'debris') {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - size * 0.5, p.y - size * 0.5, size, size);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
