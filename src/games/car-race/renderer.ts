import type { Camera2D } from '../../engine/camera';
import { drawRoundRect, FloatingTextManager, formatRaceTime, ordinalSuffix } from '../../engine/canvasUtils';
import type { ParticleSystem } from '../../engine/particles';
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

function drawTrackSurface(ctx: CanvasRenderingContext2D, track: CarTrackDef, timeSec: number): void {
  const pts = track.spline.points;
  const hw = track.roadHalfWidth;

  // Background terrain fill
  ctx.fillStyle = track.bgColor;
  ctx.fillRect(track.spline.minX - 900, track.spline.minY - 900, track.spline.maxX - track.spline.minX + 1800, track.spline.maxY - track.spline.minY + 1800);

  // Subtle coastal water waves or desert mesa rings
  if (track.id === 'coastal') {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 4;
    const waveOffset = Math.sin(timeSec * 1.4) * 14;
    for (let y = track.spline.minY - 600; y < track.spline.maxY + 600; y += 110) {
      ctx.beginPath();
      for (let x = track.spline.minX - 600; x < track.spline.maxX + 600; x += 80) {
        const wy = y + Math.sin(x * 0.01 + timeSec * 1.8) * 10 + waveOffset;
        if (x === track.spline.minX - 600) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Helper to stroke the closed spline path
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

  // Wide beach/shoulder/cliff skirt
  traceLoop();
  ctx.strokeStyle = track.shoulderColor;
  ctx.lineWidth = (hw + 38) * 2;
  ctx.stroke();

  // Outer barrier border shadow
  traceLoop();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = (hw + 14) * 2;
  ctx.stroke();

  // Alternating rumble curbs
  traceLoop();
  ctx.strokeStyle = track.curbB;
  ctx.lineWidth = (hw + 8) * 2;
  ctx.stroke();

  ctx.save();
  traceLoop();
  ctx.strokeStyle = track.curbA;
  ctx.lineWidth = (hw + 8) * 2;
  ctx.setLineDash([28, 28]);
  ctx.stroke();
  ctx.restore();

  // Main asphalt roadbed
  traceLoop();
  ctx.strokeStyle = track.asphaltColor;
  ctx.lineWidth = hw * 2;
  ctx.stroke();

  // Crisp edge lines
  traceLoop();
  ctx.strokeStyle = track.asphaltEdge;
  ctx.lineWidth = (hw - 4) * 2;
  ctx.stroke();

  traceLoop();
  ctx.strokeStyle = track.asphaltColor;
  ctx.lineWidth = (hw - 8) * 2;
  ctx.stroke();

  // Dashed center lane line
  ctx.save();
  traceLoop();
  ctx.strokeStyle = track.stripeColor;
  ctx.lineWidth = 4;
  ctx.globalAlpha = 0.6;
  ctx.setLineDash([26, 28]);
  ctx.stroke();
  ctx.restore();

  // Checkered start / finish line at index 0
  const p0 = pts[0];
  const tang = track.spline.tangents[0];
  const angle = Math.atan2(tang.y, tang.x);
  ctx.save();
  ctx.translate(p0.x, p0.y);
  ctx.rotate(angle);
  const rows = 2;
  const cols = 12;
  const cellW = 14;
  const cellH = (hw * 2 - 12) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#0b0f18';
      ctx.fillRect(-cellW + r * cellW, -(hw - 6) + c * cellH, cellW, cellH);
    }
  }
  // Overhead start gantry posts
  ctx.fillStyle = track.accentColor;
  ctx.fillRect(-16, -hw - 16, 32, 12);
  ctx.fillRect(-16, hw + 4, 32, 12);
  ctx.restore();
}

function drawScenery(ctx: CanvasRenderingContext2D, track: CarTrackDef): void {
  for (const prop of track.props) {
    ctx.save();
    ctx.translate(prop.x, prop.y);
    ctx.rotate(prop.rotation);

    if (prop.kind === 'palm') {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.arc(8, 8, prop.size * 0.72, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3);
        ctx.fillStyle = i % 2 === 0 ? '#1ca063' : '#26ba73';
        ctx.beginPath();
        ctx.ellipse(prop.size * 0.45, 0, prop.size * 0.52, prop.size * 0.19, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#8b5e34';
      ctx.beginPath();
      ctx.arc(0, 0, prop.size * 0.16, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop.kind === 'pine') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.arc(6, 7, prop.size * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = prop.color;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a - 0.3) * prop.size * 0.45, Math.sin(a - 0.3) * prop.size * 0.45);
        ctx.lineTo(Math.cos(a) * prop.size * 0.85, Math.sin(a) * prop.size * 0.85);
        ctx.lineTo(Math.cos(a + 0.3) * prop.size * 0.45, Math.sin(a + 0.3) * prop.size * 0.45);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#2d8064';
      ctx.beginPath();
      ctx.arc(0, 0, prop.size * 0.25, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop.kind === 'building') {
      const s = prop.size * 1.45;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(-s * 0.5 + 8, -s * 0.5 + 10, s, s);
      ctx.fillStyle = prop.color;
      ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
      ctx.strokeStyle = prop.rotation > Math.PI ? '#00e5ff' : '#ff3b6b';
      ctx.lineWidth = 2;
      ctx.strokeRect(-s * 0.5 + 2, -s * 0.5 + 2, s - 4, s - 4);
      ctx.fillStyle = 'rgba(255, 224, 138, 0.25)';
      ctx.fillRect(-s * 0.22, -s * 0.22, s * 0.44, s * 0.44);
    } else if (prop.kind === 'mesa') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.arc(6, 8, prop.size * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = prop.color;
      ctx.beginPath();
      ctx.arc(0, 0, prop.size * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c4633e';
      ctx.beginPath();
      ctx.arc(-2, -2, prop.size * 0.58, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop.kind === 'cactus') {
      ctx.fillStyle = '#2d6a4f';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-13, -4, 26, 8);
    } else if (prop.kind === 'lamp') {
      ctx.fillStyle = 'rgba(0, 229, 255, 0.16)';
      ctx.beginPath();
      ctx.arc(0, 0, prop.size * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = prop.color;
      ctx.beginPath();
      ctx.arc(0, 0, prop.size * 0.48, 0, Math.PI * 2);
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
  const primary = livery[0];
  const secondary = livery[1];

  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  drawRoundRect(ctx, -25, -13 + 5, 50, 26, 6);
  ctx.fill();

  // Front steerable wheels
  ctx.fillStyle = '#0d1016';
  for (const wy of [-13, 13]) {
    ctx.save();
    ctx.translate(14, wy);
    ctx.rotate(car.steerVisual * 0.35);
    ctx.fillRect(-6, -3.2, 12, 6.4);
    ctx.restore();
  }
  // Rear wheels
  ctx.fillRect(-19, -16, 13, 6.4);
  ctx.fillRect(-19, 9.6, 13, 6.4);

  // Nitro flames
  if (car.boosting) {
    const flen = 18 + Math.random() * 18;
    for (const ey of [-7, 7]) {
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.moveTo(-24, ey - 3.5);
      ctx.lineTo(-24 - flen, ey);
      ctx.lineTo(-24, ey + 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-24, ey - 1.8);
      ctx.lineTo(-24 - flen * 0.55, ey);
      ctx.lineTo(-24, ey + 1.8);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Slipstream air streaks
  if (car.slipstream > 0.2) {
    ctx.strokeStyle = `rgba(0, 229, 255, ${car.slipstream * 0.65})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(28, -14);
    ctx.lineTo(-10, -20);
    ctx.moveTo(28, 14);
    ctx.lineTo(-10, 20);
    ctx.stroke();
  }

  if (spec.bodyStyle === 'supra') {
    // Smooth widebody coupe
    ctx.fillStyle = primary;
    drawRoundRect(ctx, -24, -12.5, 48, 25, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Hood & windshield
    ctx.fillStyle = '#0f172a';
    drawRoundRect(ctx, -9, -9.5, 21, 19, 5);
    ctx.fill();
    // Roof panel
    ctx.fillStyle = primary;
    drawRoundRect(ctx, -7, -7.2, 11, 14.4, 3);
    ctx.fill();
    // Center racing stripe
    ctx.fillStyle = secondary;
    ctx.fillRect(10, -2.2, 13, 4.4);
    // Iconic curved hoop wing
    ctx.fillStyle = '#111827';
    ctx.fillRect(-23.5, -13, 6.5, 26);
    ctx.fillStyle = primary;
    ctx.fillRect(-22, -11.5, 4, 23);
  } else if (spec.bodyStyle === 'bmw') {
    // Boxy E30 sports sedan with flared fenders
    ctx.fillStyle = '#f1f5f9';
    drawRoundRect(ctx, -24, -12.5, 48, 25, 3.5);
    ctx.fill();
    // Tri-color motorsport stripes along hood/roof
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-22, -7.5, 44, 3.2);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(-22, -4.3, 44, 3.2);
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(-22, -1.1, 44, 3.2);
    // Greenhouse
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-11, -9.5, 20, 19);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-8, -7.5, 12, 15);
    // Front lip spoiler
    ctx.fillStyle = primary;
    ctx.fillRect(21, -12, 3, 24);
  } else {
    // Vintage wedge supercar (Countach-inspired)
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(26, -7);
    ctx.lineTo(26, 7);
    ctx.lineTo(14, 13.5);
    ctx.lineTo(-24, 13.5);
    ctx.lineTo(-24, -13.5);
    ctx.lineTo(14, -13.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Wedge canopy windshield
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.moveTo(14, -8);
    ctx.lineTo(14, 8);
    ctx.lineTo(-10, 9.5);
    ctx.lineTo(-10, -9.5);
    ctx.closePath();
    ctx.fill();
    // Rear engine louvers
    ctx.fillStyle = '#1e293b';
    for (let lx = -19; lx <= -12; lx += 3.2) {
      ctx.fillRect(lx, -7, 1.8, 14);
    }
    // Wide wedge rear wing
    ctx.fillStyle = secondary;
    ctx.fillRect(-25, -15, 7, 30);
    ctx.fillStyle = primary;
    ctx.fillRect(-24, -13.5, 5, 27);
  }

  // Headlight glow cones
  ctx.fillStyle = 'rgba(255, 250, 205, 0.9)';
  ctx.fillRect(22, -9.5, 2.5, 4);
  ctx.fillRect(22, 5.5, 2.5, 4);

  // Tail/brake glow
  ctx.fillStyle = car.drifting ? '#ff1744' : '#b91c1c';
  ctx.fillRect(-24.5, -9, 2, 5);
  ctx.fillRect(-24.5, 4, 2, 5);

  ctx.restore();

  // Name tag above car (for opponents or subtle local marker)
  ctx.save();
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  const label = isLocal ? 'YOU' : car.name;
  ctx.fillStyle = 'rgba(7, 10, 18, 0.72)';
  const tw = ctx.measureText(label).width + 10;
  drawRoundRect(ctx, car.x - tw / 2, car.y - 36, tw, 16, 4);
  ctx.fill();
  ctx.fillStyle = isLocal ? '#ffb703' : '#e2e8f0';
  ctx.fillText(label, car.x, car.y - 24);
  ctx.restore();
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
  const mapW = 148;
  const mapH = 112;
  const mx = width - mapW - 16;
  const my = hasTouch ? 58 : height - mapH - 18;
  const pad = 14;

  const spanX = Math.max(1, track.spline.maxX - track.spline.minX);
  const spanY = Math.max(1, track.spline.maxY - track.spline.minY);
  const scale = Math.min((mapW - pad * 2) / spanX, (mapH - pad * 2) / spanY);
  const cx = (track.spline.minX + track.spline.maxX) / 2;
  const cy = (track.spline.minY + track.spline.maxY) / 2;

  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 22, 0.78)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 1.5;
  drawRoundRect(ctx, mx, my, mapW, mapH, 10);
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
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 6;
  ctx.stroke();

  for (const c of cars) {
    const isLocal = c.id === localCarId;
    const livery = CAR_LIVERIES[c.colorIndex % CAR_LIVERIES.length];
    ctx.fillStyle = isLocal ? '#ffb703' : livery[0];
    ctx.beginPath();
    ctx.arc(toMapX(c.x), toMapY(c.y), isLocal ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (isLocal) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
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
  ctx.save();

  // Arcade cluster: Position, Lap, Speed, Nitro Boost
  const boxX = 18;
  const boxY = hasTouch ? 58 : height - 122;
  ctx.fillStyle = 'rgba(9, 13, 22, 0.8)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1.5;
  drawRoundRect(ctx, boxX, boxY, 240, 102, 10);
  ctx.fill();
  ctx.stroke();

  // Position
  ctx.font = '900 32px "Orbitron", sans-serif';
  ctx.fillStyle = '#ffb703';
  ctx.fillText(ordinalSuffix(localCar.position), boxX + 14, boxY + 38);
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillStyle = '#8da2c0';
  ctx.fillText(`/ ${totalCars}`, boxX + 98, boxY + 35);

  // Lap & Timer
  const displayLap = Math.min(lapsTotal, Math.max(1, localCar.lap));
  ctx.font = '700 14px "Orbitron", sans-serif';
  ctx.fillStyle = '#f3f6ff';
  ctx.fillText(`LAP ${displayLap}/${lapsTotal}`, boxX + 144, boxY + 25);
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillStyle = '#00e5ff';
  ctx.fillText(formatRaceTime(raceTime), boxX + 144, boxY + 42);

  // Speedometer
  const kmh = Math.round(Math.abs(localCar.speed) * 0.42);
  ctx.font = '900 22px "Orbitron", sans-serif';
  ctx.fillStyle = localCar.boosting ? '#00e5ff' : '#ffffff';
  ctx.fillText(`${kmh}`, boxX + 14, boxY + 72);
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillStyle = '#8da2c0';
  ctx.fillText('KM/H', boxX + 74, boxY + 71);

  // Nitro boost gauge
  const gaugeX = boxX + 14;
  const gaugeY = boxY + 82;
  const gaugeW = 212;
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  drawRoundRect(ctx, gaugeX, gaugeY, gaugeW, 10, 5);
  ctx.fill();
  const fillW = (Math.max(0, Math.min(100, localCar.boostMeter)) / 100) * gaugeW;
  const grad = ctx.createLinearGradient(gaugeX, 0, gaugeX + gaugeW, 0);
  grad.addColorStop(0, '#ff3b6b');
  grad.addColorStop(0.5, '#ffb703');
  grad.addColorStop(1, '#00e5ff');
  ctx.fillStyle = grad;
  if (fillW > 2) {
    drawRoundRect(ctx, gaugeX, gaugeY, fillW, 10, 5);
    ctx.fill();
  }

  ctx.restore();
}

export function renderCarRace(r: CarRenderContext): void {
  const { ctx, width, height, track, cars, localCarId, camera, skids, particles, callouts, lapsTotal, raceTime } = r;

  ctx.fillStyle = track.bgColor;
  ctx.fillRect(0, 0, width, height);

  camera.applyTransform(ctx, width, height);

  drawTrackSurface(ctx, track, raceTime);

  // Persistent fading skidmarks
  ctx.save();
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let i = 0; i < skids.length; i++) {
    const s = skids[i];
    ctx.strokeStyle = `rgba(12, 14, 18, ${s.alpha})`;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.restore();

  drawScenery(ctx, track);

  // Draw non-local cars first so local car sits cleanly on top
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
