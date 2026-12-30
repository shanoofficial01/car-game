import type { Camera2D } from '../../engine/camera';
import { drawRoundRect, FloatingTextManager, formatRaceTime, ordinalSuffix } from '../../engine/canvasUtils';
import type { ParticleSystem } from '../../engine/particles';
import { getAsphaltPattern, getTerrainPattern } from '../../engine/textures';
import { CAR_LIVERIES, getCarSpec } from './roster';
import type { CarTrackDef } from './tracks';

export interface SkidMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

export interface CarEntityRender {
  id: string;
  name: string;
  selectionId: string;
  colorIndex: number;
  isBot: boolean;
  x: number;
  y: number;
  angle: number;
  speed: number;
  steerVisual: number;
  drifting: boolean;
  boosting: boolean;
  slipstream: number;
  boostMeter: number;
  lap: number;
  finished: boolean;
  position: number;
}

export interface CarRenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  track: CarTrackDef;
  cars: CarEntityRender[];
  localCarId: string;
  camera: Camera2D;
  skids: SkidMark[];
  particles: ParticleSystem;
  callouts: FloatingTextManager;
  lapsTotal: number;
  raceTime: number;
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  const r = Math.min(255, Math.max(0, Math.round(((num >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((num >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((num & 255) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

function drawTrackSurface(ctx: CanvasRenderingContext2D, track: CarTrackDef, timeSec: number): void {
  const pts = track.spline.points;
  const hw = track.roadHalfWidth;
  const bx = track.spline.minX - 950;
  const by = track.spline.minY - 950;
  const bw = track.spline.maxX - track.spline.minX + 1900;
  const bh = track.spline.maxY - track.spline.minY + 1900;

  // Textured terrain base
  const terrainKind =
    track.id === 'coastal'
      ? 'ocean'
      : track.id === 'desert-canyon'
      ? 'desert'
      : track.id === 'mountain-touge'
      ? 'alpine'
      : 'city';
  const terrainPat = getTerrainPattern(ctx, terrainKind);
  ctx.fillStyle = terrainPat || track.bgColor;
  ctx.fillRect(bx, by, bw, bh);

  const traceLoop = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.closePath();
  };

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Coastal shoreline surf & shallow turquoise shelf
  if (track.id === 'coastal') {
    const surfWave = Math.sin(timeSec * 1.8) * 6;
    traceLoop();
    ctx.strokeStyle = 'rgba(20, 148, 178, 0.45)';
    ctx.lineWidth = (hw + 96 + surfWave) * 2;
    ctx.stroke();

    traceLoop();
    ctx.strokeStyle = 'rgba(232, 248, 255, 0.36)';
    ctx.lineWidth = (hw + 72 + surfWave * 0.5) * 2;
    ctx.stroke();
  }

  // Natural gravel/sand/concrete runoff shoulder
  traceLoop();
  ctx.strokeStyle =
    track.id === 'coastal'
      ? '#c8b07a'
      : track.id === 'desert-canyon'
      ? '#b36b3e'
      : track.id === 'mountain-touge'
      ? '#3c454a'
      : '#202630';
  ctx.lineWidth = (hw + 44) * 2;
  ctx.stroke();

  // Subtle runoff gravel shadow transition
  traceLoop();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.lineWidth = (hw + 22) * 2;
  ctx.stroke();

  // Concrete / Armco barrier wall base
  traceLoop();
  ctx.strokeStyle = '#6c7582';
  ctx.lineWidth = (hw + 16) * 2;
  ctx.stroke();
  traceLoop();
  ctx.strokeStyle = '#38404a';
  ctx.lineWidth = (hw + 13) * 2;
  ctx.stroke();

  // FIA-style alternating rumble curbing
  const curbA = track.id === 'desert-canyon' ? '#c87f00' : track.id === 'mountain-touge' ? '#c42b38' : '#b82534';
  const curbB = track.id === 'neon-city' ? '#9ba6b8' : '#d7dce3';
  traceLoop();
  ctx.strokeStyle = curbB;
  ctx.lineWidth = (hw + 9) * 2;
  ctx.stroke();
  ctx.save();
  traceLoop();
  ctx.strokeStyle = curbA;
  ctx.lineWidth = (hw + 9) * 2;
  ctx.setLineDash([24, 24]);
  ctx.stroke();
  ctx.restore();

  // Realistic textured asphalt surface
  const asphaltPat = getAsphaltPattern(ctx, track.id === 'neon-city');
  traceLoop();
  ctx.strokeStyle = asphaltPat || track.asphaltColor;
  ctx.lineWidth = hw * 2;
  ctx.stroke();

  // Wet city street ambient reflection sheen
  if (track.id === 'neon-city') {
    ctx.save();
    traceLoop();
    ctx.strokeStyle = 'rgba(85, 145, 225, 0.08)';
    ctx.lineWidth = hw * 1.45;
    ctx.stroke();
    ctx.restore();
  }

  // Darkened rubber racing groove
  ctx.save();
  traceLoop();
  ctx.strokeStyle = 'rgba(8, 10, 14, 0.24)';
  ctx.lineWidth = hw * 0.92;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.lineWidth = hw * 0.22;
  ctx.stroke();
  ctx.restore();

  // Weathered white edge lines
  traceLoop();
  ctx.strokeStyle = 'rgba(228, 232, 238, 0.72)';
  ctx.lineWidth = (hw - 3) * 2;
  ctx.stroke();
  traceLoop();
  ctx.strokeStyle = asphaltPat || track.asphaltColor;
  ctx.lineWidth = (hw - 7) * 2;
  ctx.stroke();

  // Subtle dashed center divider
  ctx.save();
  traceLoop();
  ctx.strokeStyle = track.id === 'coastal' || track.id === 'desert-canyon' ? 'rgba(235, 192, 65, 0.5)' : 'rgba(225, 230, 240, 0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([22, 34]);
  ctx.stroke();
  ctx.restore();

  // Periodic Armco barrier stanchion bolts along outer edges
  ctx.save();
  ctx.fillStyle = '#adb5c2';
  for (let i = 0; i < pts.length; i += 6) {
    const p = pts[i];
    const n = track.spline.normals[i];
    for (const s of [-1, 1]) {
      ctx.fillRect(p.x + n.x * s * (hw + 14.5) - 1.5, p.y + n.y * s * (hw + 14.5) - 1.5, 3, 3);
    }
  }
  ctx.restore();

  // Checkered start / finish line + starting grid boxes (P1–P4)
  const p0 = pts[0];
  const tang = track.spline.tangents[0];
  const angle = Math.atan2(tang.y, tang.x);
  ctx.save();
  ctx.translate(p0.x, p0.y);
  ctx.rotate(angle);

  // Grid boxes behind line
  ctx.strokeStyle = 'rgba(240, 244, 248, 0.6)';
  ctx.lineWidth = 2.5;
  for (let idx = 0; idx < 4; idx++) {
    const row = Math.floor(idx / 2);
    const col = idx % 2 === 0 ? -1 : 1;
    const gx = -(54 + row * 68);
    const gy = col * 34;
    ctx.beginPath();
    ctx.moveTo(gx + 26, gy - 18);
    ctx.lineTo(gx + 34, gy - 18);
    ctx.lineTo(gx + 34, gy + 18);
    ctx.lineTo(gx + 26, gy + 18);
    ctx.stroke();
  }

  // Checkered finish strip
  const rows = 3;
  const cols = 16;
  const cellW = 10;
  const cellH = (hw * 2 - 14) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#eef1f5' : '#11151c';
      ctx.fillRect(-15 + r * cellW, -(hw - 7) + c * cellH, cellW, cellH);
    }
  }

  // Overhead steel truss gantry shadow + structure
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.fillRect(10, -hw - 18, 22, (hw + 18) * 2);
  ctx.fillStyle = '#2c3540';
  ctx.fillRect(-10, -hw - 20, 20, (hw + 20) * 2);
  ctx.strokeStyle = '#687484';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-10, -hw - 20, 20, (hw + 20) * 2);
  for (let y = -hw; y < hw; y += 20) {
    ctx.beginPath();
    ctx.moveTo(-10, y);
    ctx.lineTo(10, y + 20);
    ctx.moveTo(10, y);
    ctx.lineTo(-10, y + 20);
    ctx.stroke();
  }
  ctx.fillStyle = '#0c1015';
  ctx.fillRect(-12, -hw - 24, 24, 18);
  ctx.fillRect(-12, hw + 6, 24, 18);
  ctx.restore();
}

function drawScenery(ctx: CanvasRenderingContext2D, track: CarTrackDef): void {
  for (const prop of track.props) {
    ctx.save();
    ctx.translate(prop.x, prop.y);

    if (prop.kind === 'palm') {
      // Cast shadow offset diagonally
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.beginPath();
      ctx.ellipse(12, 14, prop.size * 0.7, prop.size * 0.62, 0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(prop.rotation);
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 4);
        const frondGrad = ctx.createLinearGradient(0, 0, prop.size * 0.98, 0);
        frondGrad.addColorStop(0, '#1e5b34');
        frondGrad.addColorStop(0.55, '#2e7d47');
        frondGrad.addColorStop(1, '#4c9a59');
        ctx.fillStyle = frondGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(prop.size * 0.48, -prop.size * 0.16, prop.size * 0.98, 0);
        ctx.quadraticCurveTo(prop.size * 0.48, prop.size * 0.16, 0, 0);
        ctx.fill();
        ctx.strokeStyle = 'rgba(18, 52, 28, 0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(prop.size * 0.92, 0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#5c4028';
      ctx.beginPath();
      ctx.arc(0, 0, prop.size * 0.14, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop.kind === 'pine') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.arc(9, 10, prop.size * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(prop.rotation);
      for (let layer = 0; layer < 3; layer++) {
        const rad = prop.size * (0.9 - layer * 0.24);
        ctx.fillStyle = layer === 0 ? '#162f23' : layer === 1 ? '#1e4230' : '#2e5d43';
        ctx.beginPath();
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6 + layer * 0.25;
          const rr = i % 2 === 0 ? rad : rad * 0.56;
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
      }
    } else if (prop.kind === 'building') {
      const s = prop.size * 1.65;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.fillRect(-s * 0.5 + 12, -s * 0.5 + 14, s, s);
      const roof = ctx.createLinearGradient(-s * 0.5, -s * 0.5, s * 0.5, s * 0.5);
      roof.addColorStop(0, '#2c3340');
      roof.addColorStop(1, '#181c24');
      ctx.fillStyle = roof;
      ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
      ctx.strokeStyle = '#434d5c';
      ctx.lineWidth = 3;
      ctx.strokeRect(-s * 0.5 + 2, -s * 0.5 + 2, s - 4, s - 4);
      // Rooftop HVAC units / glass skylight
      ctx.fillStyle = '#3a4352';
      ctx.fillRect(-s * 0.34, -s * 0.32, s * 0.24, s * 0.18);
      ctx.fillRect(s * 0.08, s * 0.14, s * 0.22, s * 0.2);
      ctx.fillStyle = 'rgba(20, 32, 48, 0.9)';
      ctx.fillRect(-s * 0.05, -s * 0.28, s * 0.32, s * 0.24);
      ctx.strokeStyle = 'rgba(130, 175, 220, 0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-s * 0.05, -s * 0.28, s * 0.32, s * 0.24);
      if (prop.rotation > Math.PI * 1.1) {
        ctx.strokeStyle = 'rgba(235, 192, 65, 0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, s * 0.16, s * 0.15, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (prop.kind === 'mesa') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.ellipse(10, 12, prop.size * 1.05, prop.size * 0.85, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(prop.rotation);
      const layers = [
        [1.0, '#6e2d1b'],
        [0.82, '#8c3b23'],
        [0.62, '#b0512e'],
        [0.44, '#c7693f'],
      ] as const;
      for (const [sc, col] of layers) {
        ctx.fillStyle = col;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          const wobble = 0.85 + Math.sin(i * 2.7 + prop.size) * 0.15;
          const x = Math.cos(a) * prop.size * sc * wobble;
          const y = Math.sin(a) * prop.size * sc * wobble;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      }
    } else if (prop.kind === 'cactus') {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(4, 5, 12, 7, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(prop.rotation);
      ctx.fillStyle = '#335c3d';
      drawRoundRect(ctx, -12, -4, 24, 8, 4);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop.kind === 'lamp') {
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, prop.size * 1.3);
      glow.addColorStop(0, 'rgba(255, 232, 185, 0.35)');
      glow.addColorStop(0.45, 'rgba(255, 210, 145, 0.1)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, prop.size * 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.arc(4, 5, prop.size * 0.45, 0, Math.PI * 2);
      ctx.fill();
      const rg = ctx.createRadialGradient(-4, -4, 2, 0, 0, prop.size * 0.5);
      rg.addColorStop(0, '#9aa2ad');
      rg.addColorStop(1, '#4b525c');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, prop.size * 0.46, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export function drawCarSprite(
  ctx: CanvasRenderingContext2D,
  car: CarEntityRender,
  isLocal: boolean
): void {
  const spec = getCarSpec(car.selectionId);
  const livery = CAR_LIVERIES[car.colorIndex % CAR_LIVERIES.length] || [spec.accentColor, spec.secondaryColor];
  const baseColor = spec.bodyStyle === 'bmw' && car.colorIndex % 2 === 1 ? '#eef2f6' : livery[0];
  const trimColor = livery[1];

  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);

  // Soft headlight projector beams onto tarmac
  const beamGrad = ctx.createLinearGradient(28, 0, 140, 0);
  beamGrad.addColorStop(0, 'rgba(255, 250, 224, 0.24)');
  beamGrad.addColorStop(1, 'rgba(255, 250, 224, 0)');
  ctx.fillStyle = beamGrad;
  for (const hy of [-9, 9]) {
    ctx.beginPath();
    ctx.moveTo(26, hy - 3);
    ctx.lineTo(138, hy - 22);
    ctx.lineTo(138, hy + 22);
    ctx.lineTo(26, hy + 3);
    ctx.closePath();
    ctx.fill();
  }

  // Multi-layer ambient occlusion underbody shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  drawRoundRect(ctx, -31, -13, 64, 32, 9);
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
  drawRoundRect(ctx, -34, -15, 70, 36, 11);
  ctx.fill();

  // Realistic rubber tires inside wheel arches
  ctx.fillStyle = '#0e1116';
  for (const wy of [-14, 14]) {
    ctx.save();
    ctx.translate(17, wy);
    ctx.rotate(car.steerVisual * 0.32);
    drawRoundRect(ctx, -6.5, -3.5, 13, 7, 1.8);
    ctx.fill();
    ctx.restore();
  }
  drawRoundRect(ctx, -23, -17.5, 14, 7.2, 1.8);
  ctx.fill();
  drawRoundRect(ctx, -23, 10.3, 14, 7.2, 1.8);
  ctx.fill();

  // Nitro exhaust flame
  if (car.boosting) {
    const flen = 22 + Math.random() * 20;
    for (const ey of [-7.5, 7.5]) {
      const fg = ctx.createLinearGradient(-28, ey, -28 - flen, ey);
      fg.addColorStop(0, '#ffffff');
      fg.addColorStop(0.28, '#38bdf8');
      fg.addColorStop(0.7, '#f97316');
      fg.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-28, ey - 3.6);
      ctx.lineTo(-28 - flen, ey);
      ctx.lineTo(-28, ey + 3.6);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Twin metallic exhaust tips
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-31, -9, 4, 3);
  ctx.fillRect(-31, 6, 4, 3);

  // Slipstream air ribbons
  if (car.slipstream > 0.22) {
    ctx.strokeStyle = `rgba(210, 240, 255, ${car.slipstream * 0.5})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(32, -16);
    ctx.lineTo(-14, -22);
    ctx.moveTo(32, 16);
    ctx.lineTo(-14, 22);
    ctx.stroke();
  }

  // Metallic automotive clearcoat gradient across car width
  const bodyGrad = ctx.createLinearGradient(0, -15, 0, 15);
  bodyGrad.addColorStop(0, shadeHex(baseColor, 0.72));
  bodyGrad.addColorStop(0.32, shadeHex(baseColor, 1.18));
  bodyGrad.addColorStop(0.55, baseColor);
  bodyGrad.addColorStop(0.84, shadeHex(baseColor, 0.85));
  bodyGrad.addColorStop(1, shadeHex(baseColor, 0.56));

  if (spec.bodyStyle === 'supra') {
    // Widebody sculpted GT coupe (Mk4 Supra silhouette)
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(30, -9);
    ctx.quadraticCurveTo(32, 0, 30, 9);
    ctx.lineTo(20, 14.5);
    ctx.lineTo(-20, 15);
    ctx.quadraticCurveTo(-29, 13, -30, 8);
    ctx.lineTo(-30, -8);
    ctx.quadraticCurveTo(-29, -13, -20, -15);
    ctx.lineTo(20, -14.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Front carbon splitter
    ctx.fillStyle = '#161b22';
    ctx.fillRect(28, -11, 2.5, 22);
    // Hood crease lines & vents
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(26, -7);
    ctx.lineTo(10, -8.5);
    ctx.moveTo(26, 7);
    ctx.lineTo(10, 8.5);
    ctx.stroke();
    ctx.fillStyle = '#161b22';
    ctx.fillRect(16, -6.5, 6, 2.2);
    ctx.fillRect(16, 4.3, 6, 2.2);

    // Side mirrors
    ctx.fillStyle = shadeHex(baseColor, 0.9);
    ctx.fillRect(7, -17.5, 4, 3);
    ctx.fillRect(7, 14.5, 4, 3);

    // Wraparound tinted windshield & rear hatch glass
    const glassGrad = ctx.createLinearGradient(12, -10, -18, 10);
    glassGrad.addColorStop(0, '#0f172a');
    glassGrad.addColorStop(0.5, '#1e2f46');
    glassGrad.addColorStop(1, '#090d14');
    ctx.fillStyle = glassGrad;
    drawRoundRect(ctx, -18, -10.5, 31, 21, 6);
    ctx.fill();
    // Diagonal sky reflection highlight
    ctx.strokeStyle = 'rgba(225, 240, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(9, -8);
    ctx.lineTo(4, 6);
    ctx.stroke();

    // Painted roof panel
    ctx.fillStyle = bodyGrad;
    drawRoundRect(ctx, -11, -8.2, 14, 16.4, 3.5);
    ctx.fill();

    // Curved iconic hoop rear wing
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(-29, -13.5, 8, 27);
    ctx.fillStyle = shadeHex(baseColor, 0.96);
    drawRoundRect(ctx, -28.5, -14.5, 6.5, 29, 2.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else if (spec.bodyStyle === 'bmw') {
    // Classic E30 flared touring sedan
    ctx.fillStyle = bodyGrad;
    drawRoundRect(ctx, -29, -14, 58, 28, 3.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.62)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Flared box fender highlight lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(27, -12);
    ctx.lineTo(-27, -12);
    ctx.moveTo(27, 12);
    ctx.lineTo(-27, 12);
    ctx.stroke();

    // Subtle M-motorsport diagonal hood/roof tri-stripe
    ctx.save();
    ctx.beginPath();
    drawRoundRect(ctx, -28, -13, 56, 26, 3);
    ctx.clip();
    ctx.translate(15, 0);
    ctx.rotate(0.45);
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(-2, -18, 3.5, 36);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(1.5, -18, 3.5, 36);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(5, -18, 3.5, 36);
    ctx.restore();

    // Black front twin-kidney grille trim
    ctx.fillStyle = '#0f131a';
    ctx.fillRect(27.5, -5.5, 2, 4.5);
    ctx.fillRect(27.5, 1, 2, 4.5);

    // Side mirrors
    ctx.fillStyle = '#1e242c';
    ctx.fillRect(8, -16.8, 3.5, 2.8);
    ctx.fillRect(8, 14, 3.5, 2.8);

    // Squared greenhouse glass
    ctx.fillStyle = '#0f1826';
    ctx.fillRect(-16, -10.5, 27, 21);
    ctx.strokeStyle = 'rgba(200, 225, 250, 0.3)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(8, -8);
    ctx.lineTo(5, 7);
    ctx.stroke();

    // Painted flat roof
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(-11, -8.5, 15.5, 17);

    // Motorsport rear wing lip
    ctx.fillStyle = trimColor;
    ctx.fillRect(-28.5, -13, 4, 26);
  } else {
    // Vintage wedge supercar (Countach-inspired)
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(31, -8);
    ctx.lineTo(31, 8);
    ctx.lineTo(17, 15);
    ctx.lineTo(-29, 15.5);
    ctx.lineTo(-30, -15.5);
    ctx.lineTo(17, -15);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // NACA side air ducts
    ctx.fillStyle = '#11151b';
    ctx.beginPath();
    ctx.moveTo(0, -14.5);
    ctx.lineTo(-10, -11);
    ctx.lineTo(-10, -14.5);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 14.5);
    ctx.lineTo(-10, 11);
    ctx.lineTo(-10, 14.5);
    ctx.closePath();
    ctx.fill();

    // Deeply raked panoramic windshield & canopy
    ctx.fillStyle = '#0a0f18';
    ctx.beginPath();
    ctx.moveTo(19, -8.5);
    ctx.lineTo(19, 8.5);
    ctx.lineTo(-7, 10.5);
    ctx.lineTo(-7, -10.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(220, 238, 255, 0.35)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(14, -6);
    ctx.lineTo(2, 6);
    ctx.stroke();

    // Louvered rear engine deck slats
    ctx.fillStyle = '#12161d';
    for (let lx = -21; lx <= -10; lx += 3) {
      ctx.fillRect(lx, -8, 1.8, 16);
    }

    // Wide bolted wedge wing with endplates
    ctx.fillStyle = '#151921';
    ctx.fillRect(-31, -17, 8, 34);
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(-30, -15.5, 6, 31);
    ctx.fillStyle = '#0b0e13';
    ctx.fillRect(-31, -17, 8, 2.2);
    ctx.fillRect(-31, 14.8, 8, 2.2);
  }

  // Headlight lenses
  ctx.fillStyle = '#fffde7';
  ctx.fillRect(27.5, -10.5, 2.5, 4.5);
  ctx.fillRect(27.5, 6, 2.5, 4.5);

  // Realistic glowing taillights / brake intensity
  ctx.fillStyle = car.drifting ? '#ff1e3a' : '#8f121e';
  ctx.fillRect(-30, -11, 2.2, 6.5);
  ctx.fillRect(-30, 4.5, 2.2, 6.5);

  ctx.restore();

  // Compact overhead racer tag
  if (!isLocal) {
    ctx.save();
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(car.name).width + 8;
    ctx.fillStyle = 'rgba(10, 14, 20, 0.72)';
    drawRoundRect(ctx, car.x - tw / 2, car.y - 36, tw, 15, 3);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(car.name, car.x, car.y - 25);
    ctx.restore();
  }
}

function drawMinimap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  track: CarTrackDef,
  cars: CarEntityRender[],
  localCarId: string
): void {
  const hasTouch = Boolean(ctx.canvas?.parentElement?.classList.contains('has-touch'));
  const compact = width < 640;
  const mapW = compact ? 102 : 148;
  const mapH = compact ? 76 : 110;
  const mx = width - mapW - (compact ? 10 : 16);
  const my = hasTouch ? (compact ? 50 : 58) : height - mapH - (compact ? 12 : 18);
  const pad = compact ? 10 : 14;

  const spanX = Math.max(1, track.spline.maxX - track.spline.minX);
  const spanY = Math.max(1, track.spline.maxY - track.spline.minY);
  const scale = Math.min((mapW - pad * 2) / spanX, (mapH - pad * 2) / spanY);
  const cx = (track.spline.minX + track.spline.maxX) / 2;
  const cy = (track.spline.minY + track.spline.maxY) / 2;

  ctx.save();
  ctx.fillStyle = 'rgba(10, 13, 19, 0.8)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.2;
  drawRoundRect(ctx, mx, my, mapW, mapH, 8);
  ctx.fill();
  ctx.stroke();

  const toMapX = (wx: number) => mx + mapW / 2 + (wx - cx) * scale;
  const toMapY = (wy: number) => my + mapH / 2 + (wy - cy) * scale;

  ctx.beginPath();
  track.spline.points.forEach((p, idx) => {
    const px = toMapX(p.x);
    const py = toMapY(p.y);
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(220, 226, 236, 0.42)';
  ctx.lineWidth = compact ? 4 : 6;
  ctx.stroke();

  for (const c of cars) {
    const isLocal = c.id === localCarId;
    const livery = CAR_LIVERIES[c.colorIndex % CAR_LIVERIES.length];
    ctx.fillStyle = isLocal ? '#ffb703' : livery[0];
    ctx.beginPath();
    ctx.arc(toMapX(c.x), toMapY(c.y), isLocal ? (compact ? 4 : 5) : 3, 0, Math.PI * 2);
    ctx.fill();
    if (isLocal) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCarHud(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  localCar: CarEntityRender | undefined,
  totalCars: number,
  lapsTotal: number,
  raceTime: number
): void {
  if (!localCar) return;
  const hasTouch = Boolean(ctx.canvas?.parentElement?.classList.contains('has-touch'));
  const compact = width < 640;
  ctx.save();

  const boxW = compact ? 168 : 240;
  const boxH = compact ? 76 : 100;
  const boxX = compact ? 10 : 18;
  const boxY = hasTouch ? (compact ? 50 : 58) : height - boxH - (compact ? 12 : 18);

  ctx.fillStyle = 'rgba(10, 13, 19, 0.82)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 1.2;
  drawRoundRect(ctx, boxX, boxY, boxW, boxH, 9);
  ctx.fill();
  ctx.stroke();

  const displayLap = Math.min(lapsTotal, Math.max(1, localCar.lap));
  const kmh = Math.round(Math.abs(localCar.speed) * 0.42);

  if (compact) {
    ctx.font = '900 20px "Orbitron", sans-serif';
    ctx.fillStyle = '#ffb703';
    ctx.fillText(ordinalSuffix(localCar.position), boxX + 10, boxY + 26);
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`/${totalCars}`, boxX + 64, boxY + 24);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`L${displayLap}/${lapsTotal}  ${formatRaceTime(raceTime)}`, boxX + 86, boxY + 24);

    ctx.font = '900 16px "Orbitron", sans-serif';
    ctx.fillStyle = localCar.boosting ? '#38bdf8' : '#ffffff';
    ctx.fillText(`${kmh}`, boxX + 10, boxY + 50);
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('KM/H', boxX + 54, boxY + 49);

    const gx = boxX + 10;
    const gy = boxY + 58;
    const gw = boxW - 20;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    drawRoundRect(ctx, gx, gy, gw, 8, 4);
    ctx.fill();
    const fw = (Math.max(0, Math.min(100, localCar.boostMeter)) / 100) * gw;
    if (fw > 2) {
      const grad = ctx.createLinearGradient(gx, 0, gx + gw, 0);
      grad.addColorStop(0, '#ef4444');
      grad.addColorStop(0.5, '#f59e0b');
      grad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = grad;
      drawRoundRect(ctx, gx, gy, fw, 8, 4);
      ctx.fill();
    }
  } else {
    ctx.font = '900 32px "Orbitron", sans-serif';
    ctx.fillStyle = '#ffb703';
    ctx.fillText(ordinalSuffix(localCar.position), boxX + 14, boxY + 38);
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`/ ${totalCars}`, boxX + 98, boxY + 35);

    ctx.font = '700 14px "Orbitron", sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`LAP ${displayLap}/${lapsTotal}`, boxX + 144, boxY + 25);
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(formatRaceTime(raceTime), boxX + 144, boxY + 42);

    ctx.font = '900 22px "Orbitron", sans-serif';
    ctx.fillStyle = localCar.boosting ? '#38bdf8' : '#ffffff';
    ctx.fillText(`${kmh}`, boxX + 14, boxY + 72);
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('KM/H', boxX + 74, boxY + 71);

    const gx = boxX + 14;
    const gy = boxY + 82;
    const gw = 212;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    drawRoundRect(ctx, gx, gy, gw, 10, 5);
    ctx.fill();
    const fw = (Math.max(0, Math.min(100, localCar.boostMeter)) / 100) * gw;
    if (fw > 2) {
      const grad = ctx.createLinearGradient(gx, 0, gx + gw, 0);
      grad.addColorStop(0, '#ef4444');
      grad.addColorStop(0.5, '#f59e0b');
      grad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = grad;
      drawRoundRect(ctx, gx, gy, fw, 10, 5);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function renderCarRace(r: CarRenderContext): void {
  const { ctx, width, height, track, cars, localCarId, camera, skids, particles, callouts, lapsTotal, raceTime } = r;

  ctx.fillStyle = track.bgColor;
  ctx.fillRect(0, 0, width, height);

  // Mobile-aware camera zoom framing so narrow phones see upcoming corners
  const baseZoom = camera.zoom;
  const mobileScale = Math.max(0.62, Math.min(1, Math.min(width, height) / 680));
  camera.zoom = baseZoom * mobileScale;
  camera.applyTransform(ctx, width, height);
  camera.zoom = baseZoom;

  drawTrackSurface(ctx, track, raceTime);

  // Rubber skidmarks
  ctx.save();
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let i = 0; i < skids.length; i++) {
    const s = skids[i];
    ctx.strokeStyle = `rgba(10, 12, 16, ${s.alpha})`;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.restore();

  drawScenery(ctx, track);

  const sorted = [...cars].sort((a, b) => (a.id === localCarId ? 1 : b.id === localCarId ? -1 : 0));
  for (const car of sorted) {
    drawCarSprite(ctx, car, car.id === localCarId);
  }

  particles.render(ctx);
  callouts.render(ctx);

  camera.restoreTransform(ctx);

  const localCar = cars.find((c) => c.id === localCarId) || cars[0];
  drawCarHud(ctx, width, height, localCar, cars.length, lapsTotal, raceTime);
  drawMinimap(ctx, width, height, track, cars, localCarId);
}
