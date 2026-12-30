/**
 * Procedural offscreen tiled CanvasPattern generator for realistic asphalt,
 * terrain surfaces, and woven canvas fight mats.
 * Cached lazily and safely falls back when running in Node/Vitest without DOM.
 */

const patternCache = new Map<string, CanvasPattern | null>();

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return [c, ctx];
}

function buildPattern(ctx: CanvasRenderingContext2D, key: string, draw: () => HTMLCanvasElement | null): CanvasPattern | null {
  if (patternCache.has(key)) return patternCache.get(key) ?? null;
  const canvas = draw();
  if (!canvas) {
    patternCache.set(key, null);
    return null;
  }
  const pat = ctx.createPattern(canvas, 'repeat');
  patternCache.set(key, pat);
  return pat;
}

export function getAsphaltPattern(ctx: CanvasRenderingContext2D, wet: boolean): CanvasPattern | null {
  const key = wet ? 'asphalt-wet' : 'asphalt-dry';
  return buildPattern(ctx, key, () => {
    const pair = makeCanvas(128, 128);
    if (!pair) return null;
    const [c, g] = pair;
    const rand = seeded(wet ? 9182 : 4271);

    g.fillStyle = wet ? '#1a2029' : '#262b33';
    g.fillRect(0, 0, 128, 128);

    // Fine stone aggregate speckle
    for (let i = 0; i < 2400; i++) {
      const x = Math.floor(rand() * 128);
      const y = Math.floor(rand() * 128);
      const lum = wet ? 18 + Math.floor(rand() * 34) : 28 + Math.floor(rand() * 44);
      const sz = rand() < 0.85 ? 1 : 2;
      g.fillStyle = `rgb(${lum}, ${lum + (wet ? 4 : 2)}, ${lum + (wet ? 9 : 4)})`;
      g.fillRect(x, y, sz, sz);
    }

    // Subtle light specular grit flecks
    for (let i = 0; i < (wet ? 320 : 120); i++) {
      const x = Math.floor(rand() * 128);
      const y = Math.floor(rand() * 128);
      g.fillStyle = wet ? 'rgba(180, 215, 255, 0.14)' : 'rgba(235, 238, 244, 0.08)';
      g.fillRect(x, y, 1, 1);
    }

    // Hairline tarmac tar seams
    g.strokeStyle = 'rgba(8, 10, 14, 0.35)';
    g.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      let cx = rand() * 128;
      let cy = rand() * 128;
      g.beginPath();
      g.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (rand() - 0.5) * 18;
        cy += (rand() - 0.5) * 18;
        g.lineTo(cx, cy);
      }
      g.stroke();
    }

    return c;
  });
}

export function getTerrainPattern(
  ctx: CanvasRenderingContext2D,
  kind: 'ocean' | 'desert' | 'alpine' | 'city'
): CanvasPattern | null {
  return buildPattern(ctx, `terrain-${kind}`, () => {
    const pair = makeCanvas(160, 160);
    if (!pair) return null;
    const [c, g] = pair;
    const rand = seeded(kind === 'ocean' ? 111 : kind === 'desert' ? 222 : kind === 'alpine' ? 333 : 444);

    if (kind === 'ocean') {
      g.fillStyle = '#0c3f59';
      g.fillRect(0, 0, 160, 160);
      for (let i = 0; i < 110; i++) {
        const x = rand() * 160;
        const y = rand() * 160;
        const w = 16 + rand() * 28;
        const h = 2 + rand() * 2.5;
        const ang = (rand() - 0.5) * 0.08;
        g.fillStyle = rand() < 0.5 ? 'rgba(22, 108, 144, 0.22)' : 'rgba(6, 38, 58, 0.22)';
        for (const ox of [-160, 0, 160]) {
          g.beginPath();
          g.ellipse(x + ox, y, w, h, ang, 0, Math.PI * 2);
          g.fill();
        }
      }
      for (let i = 0; i < 28; i++) {
        const x = rand() * 160;
        const y = rand() * 160;
        const lw = 10 + rand() * 16;
        g.fillStyle = 'rgba(215, 245, 255, 0.06)';
        g.fillRect(x, y, lw, 1);
        if (x + lw > 160) g.fillRect(x - 160, y, lw, 1);
      }
    } else if (kind === 'desert') {
      g.fillStyle = '#9c5633';
      g.fillRect(0, 0, 160, 160);
      for (let i = 0; i < 1600; i++) {
        const x = Math.floor(rand() * 160);
        const y = Math.floor(rand() * 160);
        const r = 125 + Math.floor(rand() * 68);
        const gr = 68 + Math.floor(rand() * 48);
        const b = 40 + Math.floor(rand() * 28);
        g.fillStyle = `rgb(${r},${gr},${b})`;
        g.fillRect(x, y, rand() < 0.8 ? 1 : 2, 1);
      }
      g.strokeStyle = 'rgba(110, 46, 22, 0.25)';
      g.lineWidth = 2;
      for (let y = 12; y < 160; y += 26) {
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(50, y - 5, 110, y + 6, 160, y);
        g.stroke();
      }
    } else if (kind === 'alpine') {
      g.fillStyle = '#1e3326';
      g.fillRect(0, 0, 160, 160);
      for (let i = 0; i < 1800; i++) {
        const x = Math.floor(rand() * 160);
        const y = Math.floor(rand() * 160);
        const gr = 42 + Math.floor(rand() * 38);
        const r = 22 + Math.floor(rand() * 24);
        const b = 26 + Math.floor(rand() * 18);
        g.fillStyle = `rgb(${r},${gr},${b})`;
        g.fillRect(x, y, rand() < 0.7 ? 2 : 1, 2);
      }
    } else {
      g.fillStyle = '#141820';
      g.fillRect(0, 0, 160, 160);
      // Concrete urban blocks
      g.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      g.lineWidth = 1;
      for (let x = 0; x <= 160; x += 40) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, 160);
        g.stroke();
      }
      for (let y = 0; y <= 160; y += 40) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(160, y);
        g.stroke();
      }
      for (let i = 0; i < 900; i++) {
        const lum = 18 + Math.floor(rand() * 22);
        g.fillStyle = `rgb(${lum},${lum + 2},${lum + 6})`;
        g.fillRect(Math.floor(rand() * 160), Math.floor(rand() * 160), 1, 1);
      }
    }
    return c;
  });
}

export function getFightMatPattern(ctx: CanvasRenderingContext2D, variant: 'octagon' | 'ring'): CanvasPattern | null {
  return buildPattern(ctx, `mat-${variant}`, () => {
    const pair = makeCanvas(96, 96);
    if (!pair) return null;
    const [c, g] = pair;
    const rand = seeded(variant === 'octagon' ? 771 : 882);

    g.fillStyle = variant === 'octagon' ? '#2c3138' : '#263447';
    g.fillRect(0, 0, 96, 96);

    // Woven heavy canvas crosshatch
    g.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    g.lineWidth = 1;
    for (let i = 0; i < 96; i += 4) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 96);
      g.stroke();
    }
    g.strokeStyle = 'rgba(0, 0, 0, 0.14)';
    for (let j = 0; j < 96; j += 4) {
      g.beginPath();
      g.moveTo(0, j);
      g.lineTo(96, j);
      g.stroke();
    }

    // Subtle canvas weave grain and fight scuff marks
    for (let i = 0; i < 420; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
      g.fillRect(rand() * 96, rand() * 96, 2, 1);
    }
    g.strokeStyle = 'rgba(0, 0, 0, 0.08)';
    g.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const sx = rand() * 80;
      const sy = rand() * 80;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + 10 + rand() * 14, sy + (rand() - 0.5) * 6);
      g.stroke();
    }
    return c;
  });
}
