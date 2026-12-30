import type { Camera2D } from '../../engine/camera';
import { drawRoundRect, FloatingTextManager, formatRaceTime, ordinalSuffix } from '../../engine/canvasUtils';
import type { ParticleSystem } from '../../engine/particles';
import { getJetSpec, JET_LIVERIES } from './roster';
import type { JetTrackDef } from './tracks';

export interface JetRenderEntity {
  id: string;
  name: string;
  selectionId: string;
  colorIndex: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  bank: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  boostMeter: number;
  boosting: boolean;
  rolling: boolean;
  rollTimer: number;
  rollCooldown: number;
  stunTimer: number;
  respawnTimer: number;
  spawnShield: number;
  lockTargetId: string | null;
  lockProgress: number;
  nextGate: number;
  lap: number;
  position: number;
  kills: number;
  finished: boolean;
}

export interface ProjectileRender {
  id: string;
  kind: 'cannon' | 'missile';
  ownerId: string;
  x: number;
  y: number;
  angle: number;
}

export interface PickupRender {
  id: string;
  kind: 'ammo' | 'boost' | 'repair';
  x: number;
  y: number;
  active: boolean;
}

export interface KillFeedItem {
  text: string;
  color: string;
  age: number;
}

export interface JetRenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  track: JetTrackDef;
  jets: JetRenderEntity[];
  projectiles: ProjectileRender[];
  pickups: PickupRender[];
  localJetId: string;
  camera: Camera2D;
  particles: ParticleSystem;
  callouts: FloatingTextManager;
  killFeed: KillFeedItem[];
  lapsTotal: number;
  raceTime: number;
  lightningFlash: number;
  gateIndices: number[];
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

function drawVolumetricCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  isStorm: boolean
): void {
  const puffs = [
    [-0.45, 0.1, 0.48],
    [0.0, -0.18, 0.62],
    [0.48, 0.08, 0.46],
    [-0.18, 0.22, 0.42],
    [0.24, 0.22, 0.4],
  ];
  for (const [ox, oy, sr] of puffs) {
    const px = x + ox * radius;
    const py = y + oy * radius;
    const pr = sr * radius;
    const g = ctx.createRadialGradient(px - pr * 0.2, py - pr * 0.25, pr * 0.1, px, py, pr);
    if (isStorm) {
      g.addColorStop(0, 'rgba(110, 128, 152, 0.28)');
      g.addColorStop(1, 'rgba(20, 28, 42, 0)');
    } else {
      g.addColorStop(0, 'rgba(255, 240, 224, 0.24)');
      g.addColorStop(0.55, 'rgba(195, 170, 175, 0.12)');
      g.addColorStop(1, 'rgba(80, 75, 100, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSkyBackdrop(
  ctx: CanvasRenderingContext2D,
  track: JetTrackDef,
  camera: Camera2D,
  width: number,
  height: number,
  timeSec: number,
  lightningFlash: number
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  if (track.id === 'archipelago') {
    grad.addColorStop(0, '#0a2540');
    grad.addColorStop(0.55, '#134162');
    grad.addColorStop(1, '#362d47');
  } else if (track.id === 'storm-valley') {
    grad.addColorStop(0, '#0b1019');
    grad.addColorStop(0.6, '#1a2433');
    grad.addColorStop(1, '#263242');
  } else {
    grad.addColorStop(0, '#050811');
    grad.addColorStop(0.65, '#10182b');
    grad.addColorStop(1, '#241b36');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle golden sun-glint sheen on ocean for Archipelago
  if (track.id === 'archipelago') {
    const sunGrad = ctx.createRadialGradient(width * 0.78, height * 0.22, 10, width * 0.78, height * 0.22, Math.max(width, height) * 0.65);
    sunGrad.addColorStop(0, 'rgba(255, 200, 130, 0.22)');
    sunGrad.addColorStop(0.35, 'rgba(255, 138, 92, 0.08)');
    sunGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // Deep stratosphere stars & horizon curve for Orbital Canyon
  if (track.id === 'orbital-canyon') {
    ctx.fillStyle = 'rgba(240, 246, 255, 0.8)';
    for (let i = 0; i < 85; i++) {
      const sx = (((i * 217 - camera.x * 0.1) % width) + width) % width;
      const sy = (((i * 139 - camera.y * 0.1) % height) + height) % height;
      const r = i % 5 === 0 ? 1.8 : 1.0;
      ctx.globalAlpha = 0.28 + ((i * 13) % 10) * 0.06;
      ctx.fillRect(sx, sy, r, r);
    }
    ctx.globalAlpha = 1;
    const atmo = ctx.createLinearGradient(0, height * 0.62, 0, height);
    atmo.addColorStop(0, 'rgba(0, 0, 0, 0)');
    atmo.addColorStop(1, 'rgba(56, 189, 248, 0.14)');
    ctx.fillStyle = atmo;
    ctx.fillRect(0, height * 0.62, width, height * 0.38);
  }

  // Parallax lower terrain, topographic islands, peaks & truss pylons
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(camera.zoom * 0.82, camera.zoom * 0.82);
  ctx.translate(-camera.x * 0.5, -camera.y * 0.5);

  for (const lm of track.landmarks) {
    if (lm.kind === 'cloud') {
      drawVolumetricCloud(
        ctx,
        lm.x + Math.sin(timeSec * 0.16 + lm.y) * 20,
        lm.y,
        lm.radius,
        track.id === 'storm-valley'
      );
    } else if (lm.kind === 'island') {
      // Shallow reef shelf -> beach sand -> lush ridge elevation
      ctx.fillStyle = 'rgba(22, 138, 160, 0.28)';
      ctx.beginPath();
      ctx.ellipse(lm.x, lm.y, lm.radius * 1.18, lm.radius * 0.92, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(194, 168, 118, 0.52)';
      ctx.beginPath();
      ctx.ellipse(lm.x, lm.y, lm.radius * 0.88, lm.radius * 0.72, 0.3, 0, Math.PI * 2);
      ctx.fill();
      const ig = ctx.createRadialGradient(lm.x - lm.radius * 0.2, lm.y - lm.radius * 0.15, 6, lm.x, lm.y, lm.radius * 0.74);
      ig.addColorStop(0, '#3a6b49');
      ig.addColorStop(1, '#1e402b');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.ellipse(lm.x, lm.y, lm.radius * 0.74, lm.radius * 0.58, 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (lm.kind === 'peak') {
      // Realistic snow-capped alpine ridge with shadowed face
      const r = lm.radius;
      ctx.fillStyle = '#1b2430';
      ctx.beginPath();
      ctx.moveTo(lm.x, lm.y - r * 0.95);
      ctx.lineTo(lm.x + r * 0.9, lm.y + r * 0.65);
      ctx.lineTo(lm.x, lm.y + r * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(lm.x, lm.y - r * 0.95);
      ctx.lineTo(lm.x - r * 0.85, lm.y + r * 0.68);
      ctx.lineTo(lm.x, lm.y + r * 0.45);
      ctx.closePath();
      ctx.fill();
      // Snow cap
      ctx.fillStyle = 'rgba(220, 232, 244, 0.55)';
      ctx.beginPath();
      ctx.moveTo(lm.x, lm.y - r * 0.95);
      ctx.lineTo(lm.x - r * 0.26, lm.y - r * 0.4);
      ctx.lineTo(lm.x, lm.y - r * 0.52);
      ctx.lineTo(lm.x + r * 0.28, lm.y - r * 0.36);
      ctx.closePath();
      ctx.fill();
    } else if (lm.kind === 'pylon') {
      // Orbital metallic truss beacon
      const s = lm.radius * 0.38;
      ctx.fillStyle = 'rgba(30, 41, 59, 0.55)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 2;
      ctx.fillRect(lm.x - s, lm.y - s, s * 2, s * 2);
      ctx.strokeRect(lm.x - s, lm.y - s, s * 2, s * 2);
      ctx.beginPath();
      ctx.moveTo(lm.x - s, lm.y - s);
      ctx.lineTo(lm.x + s, lm.y + s);
      ctx.moveTo(lm.x + s, lm.y - s);
      ctx.lineTo(lm.x - s, lm.y + s);
      ctx.stroke();
      // Red/white aviation strobe
      const strobe = Math.sin(timeSec * 4 + lm.x) > 0.7;
      if (strobe) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(lm.x, lm.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // Animated slanted rain streaks in Storm Valley
  if (track.id === 'storm-valley') {
    ctx.save();
    ctx.strokeStyle = 'rgba(185, 210, 235, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 42; i++) {
      const rx = (((i * 97 + timeSec * 120) % (width + 120)) - 60);
      const ry = (((i * 173 + timeSec * 560) % (height + 120)) - 60);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 12, ry + 34);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (lightningFlash > 0.01) {
    ctx.fillStyle = `rgba(215, 235, 255, ${lightningFlash * 0.34})`;
    ctx.fillRect(0, 0, width, height);
    if (lightningFlash > 0.5) {
      ctx.strokeStyle = `rgba(240, 248, 255, ${lightningFlash * 0.85})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(width * 0.62, 0);
      ctx.lineTo(width * 0.58, height * 0.25);
      ctx.lineTo(width * 0.64, height * 0.42);
      ctx.lineTo(width * 0.55, height * 0.78);
      ctx.stroke();
    }
  }
}

function drawAerialGates(
  ctx: CanvasRenderingContext2D,
  track: JetTrackDef,
  gateIndices: number[],
  nextGateForLocal: number,
  timeSec: number
): void {
  // Subtle tactical waypoint corridor line
  ctx.save();
  ctx.strokeStyle = 'rgba(220, 232, 245, 0.09)';
  ctx.lineWidth = 2;
  ctx.setLineDash([18, 28]);
  ctx.beginPath();
  track.spline.points.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  gateIndices.forEach((splineIdx, gIdx) => {
    const pt = track.spline.points[splineIdx];
    const tang = track.spline.tangents[splineIdx];
    const angle = Math.atan2(tang.y, tang.x);
    const isNext = gIdx === nextGateForLocal;
    const pulse = isNext ? 1 + Math.sin(timeSec * 6) * 0.04 : 1;

    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(angle);
    ctx.scale(pulse, pulse);

    // Metallic turbine pylon frame ring
    ctx.strokeStyle = 'rgba(15, 23, 35, 0.85)';
    ctx.lineWidth = isNext ? 15 : 11;
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 92, 0, 0, Math.PI * 2);
    ctx.stroke();

    const frameCol = gIdx === 0 ? '#10b981' : isNext ? '#f59e0b' : '#94a3b8';
    ctx.strokeStyle = frameCol;
    ctx.lineWidth = isNext ? 6 : 3.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 92, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Inner glowing guide rim
    ctx.strokeStyle = gIdx === 0 ? 'rgba(16, 185, 129, 0.5)' : isNext ? 'rgba(245, 158, 11, 0.5)' : 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 82, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Structural aluminum pylon tips + aviation strobes
    for (const py of [-96, 86]) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(-10, py, 20, 10);
      ctx.fillStyle = isNext ? '#fef08a' : '#f8fafc';
      ctx.fillRect(-4, py + 3, 8, 4);
    }
    ctx.restore();
  });
}

function drawJetSprite(ctx: CanvasRenderingContext2D, jet: JetRenderEntity, isLocal: boolean, timeSec: number): void {
  if (jet.respawnTimer > 0) return;
  const spec = getJetSpec(jet.selectionId);
  const livery = JET_LIVERIES[jet.colorIndex % JET_LIVERIES.length] || ['#6b7785', '#d97706'];
  const primary = livery[0];
  const accent = livery[1];

  const rollScale = jet.rolling ? Math.cos(jet.rollTimer * Math.PI * 3.1) : 1 - Math.abs(jet.bank) * 0.28;

  ctx.save();
  ctx.translate(jet.x, jet.y);

  // Soft lower-altitude drop shadow
  ctx.save();
  ctx.translate(24, 30);
  ctx.rotate(jet.angle);
  ctx.scale(1, Math.max(0.25, Math.abs(rollScale)));
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.moveTo(32, 0);
  ctx.lineTo(-14, 28);
  ctx.lineTo(-26, 0);
  ctx.lineTo(-14, -28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.rotate(jet.angle);

  // Subtle wingtip condensation ribbons when banking hard
  if (Math.abs(jet.bank) > 0.45 && !jet.rolling) {
    ctx.strokeStyle = `rgba(225, 240, 255, ${Math.min(0.45, Math.abs(jet.bank) * 0.4)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-14, -27);
    ctx.lineTo(-56, -29);
    ctx.moveTo(-14, 27);
    ctx.lineTo(-56, 29);
    ctx.stroke();
  }

  // Twin titanium exhaust plumes with Mach-diamond shock cones
  const flameLen = (jet.boosting ? 58 : 26) + Math.random() * 14;
  for (const ey of [-6.2, 6.2]) {
    const pg = ctx.createLinearGradient(-24, ey, -24 - flameLen, ey);
    pg.addColorStop(0, '#fff7ed');
    pg.addColorStop(0.25, jet.boosting ? '#38bdf8' : '#f59e0b');
    pg.addColorStop(0.7, jet.boosting ? '#1d4ed8' : '#ea580c');
    pg.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.moveTo(-24, ey - 3.8);
    ctx.lineTo(-24 - flameLen, ey);
    ctx.lineTo(-24, ey + 3.8);
    ctx.closePath();
    ctx.fill();

    // Mach diamond bright shock nodes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (let d = 1; d <= (jet.boosting ? 3 : 2); d++) {
      const dx = -26 - d * (flameLen * 0.24);
      ctx.beginPath();
      ctx.moveTo(dx + 3.5, ey);
      ctx.lineTo(dx, ey - 2);
      ctx.lineTo(dx - 3.5, ey);
      ctx.lineTo(dx, ey + 2);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.save();
  ctx.scale(1, Math.sign(rollScale || 1) * Math.max(0.22, Math.abs(rollScale)));

  // Metallic directional airframe gradient
  const fuseGrad = ctx.createLinearGradient(0, -30, 0, 30);
  fuseGrad.addColorStop(0, shadeHex(primary, 0.68));
  fuseGrad.addColorStop(0.36, shadeHex(primary, 1.24));
  fuseGrad.addColorStop(0.55, primary);
  fuseGrad.addColorStop(1, shadeHex(primary, 0.56));

  // Airframe silhouette
  ctx.fillStyle = fuseGrad;
  ctx.strokeStyle = 'rgba(10, 14, 20, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (spec.wingStyle === 'phantom') {
    // Delta-canard dogfighter (Rafale / Su-57 inspired)
    ctx.moveTo(35, 0);
    ctx.lineTo(18, 4.5);
    ctx.lineTo(12, 13);
    ctx.lineTo(5, 11);
    ctx.lineTo(4, 5.5);
    ctx.lineTo(-14, 31);
    ctx.lineTo(-24, 26);
    ctx.lineTo(-22, 10);
    ctx.lineTo(-26, 9);
    ctx.lineTo(-26, -9);
    ctx.lineTo(-22, -10);
    ctx.lineTo(-24, -26);
    ctx.lineTo(-14, -31);
    ctx.lineTo(4, -5.5);
    ctx.lineTo(5, -11);
    ctx.lineTo(12, -13);
    ctx.lineTo(18, -4.5);
  } else if (spec.wingStyle === 'vanguard') {
    // Stealth diamond striker (YF-23 / F-22 inspired)
    ctx.moveTo(37, 0);
    ctx.lineTo(8, 11);
    ctx.lineTo(-8, 33);
    ctx.lineTo(-19, 29);
    ctx.lineTo(-24, 15);
    ctx.lineTo(-27, 13);
    ctx.lineTo(-27, -13);
    ctx.lineTo(-24, -15);
    ctx.lineTo(-19, -29);
    ctx.lineTo(-8, -33);
    ctx.lineTo(8, -11);
  } else {
    // Swept interceptor (F-15 / F-16 inspired)
    ctx.moveTo(35, 0);
    ctx.lineTo(10, 7.5);
    ctx.lineTo(-6, 30);
    ctx.lineTo(-17, 28);
    ctx.lineTo(-15, 11);
    ctx.lineTo(-25, 17);
    ctx.lineTo(-27, 12);
    ctx.lineTo(-25, -12);
    ctx.lineTo(-27, -17);
    ctx.lineTo(-15, -11);
    ctx.lineTo(-17, -28);
    ctx.lineTo(-6, -30);
    ctx.lineTo(10, -7.5);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Intake shadows & wing panel lines
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, -10.5, 9, 3.2);
  ctx.fillRect(0, 7.3, 9, 3.2);
  ctx.strokeStyle = 'rgba(15, 23, 35, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-4, -22);
  ctx.lineTo(-14, -22);
  ctx.moveTo(-4, 22);
  ctx.lineTo(-14, 22);
  ctx.moveTo(-16, -9);
  ctx.lineTo(-22, -9);
  ctx.moveTo(-16, 9);
  ctx.lineTo(-22, 9);
  ctx.stroke();

  // Squadron identification stripe
  ctx.fillStyle = accent;
  ctx.fillRect(-16, -15, 4, 30);
  ctx.fillRect(14, -2, 8, 4);

  // Titanium exhaust nozzles
  ctx.fillStyle = '#334155';
  ctx.fillRect(-27, -9.2, 5, 5.2);
  ctx.fillRect(-27, 4, 5, 5.2);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-28, -8.5, 2.5, 3.8);
  ctx.fillRect(-28, 4.7, 2.5, 3.8);

  // Canted twin tail stabilizers
  ctx.fillStyle = shadeHex(primary, 0.78);
  ctx.fillRect(-23, -10, 12, 2.5);
  ctx.fillRect(-23, 7.5, 12, 2.5);

  // Gold-tinted bubble cockpit canopy + pilot helmet silhouette
  const cg = ctx.createLinearGradient(0, -4.5, 14, 4.5);
  cg.addColorStop(0, '#0f172a');
  cg.addColorStop(0.5, '#7c6221');
  cg.addColorStop(1, '#d4af37');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.ellipse(9, 0, 11.5, 4.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(11, -1.3, 5, 1.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Aviation navigation lights (red port / green starboard)
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(-13, -28, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#10b981';
  ctx.beginPath();
  ctx.arc(-13, 28, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Shield bubble (barrel roll / respawn protection)
  if (jet.rolling || jet.spawnShield > 0) {
    ctx.strokeStyle = jet.rolling ? 'rgba(56, 189, 248, 0.85)' : 'rgba(16, 185, 129, 0.85)';
    ctx.fillStyle = jet.rolling ? 'rgba(56, 189, 248, 0.14)' : 'rgba(16, 185, 129, 0.12)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 38 + Math.sin(timeSec * 18) * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // EMP stun crackle ring
  if (jet.stunTimer > 0) {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, 35, timeSec * 10, timeSec * 10 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();

  // Subtle HP bar & pilot callsign
  ctx.save();
  const barW = 42;
  ctx.fillStyle = 'rgba(8, 12, 18, 0.72)';
  ctx.fillRect(jet.x - barW / 2, jet.y - 44, barW, 4.5);
  const ratio = Math.max(0, jet.hp / jet.maxHp);
  ctx.fillStyle = ratio > 0.45 ? '#10b981' : ratio > 0.25 ? '#f59e0b' : '#ef4444';
  ctx.fillRect(jet.x - barW / 2, jet.y - 44, barW * ratio, 4.5);
  if (!isLocal) {
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(jet.name, jet.x, jet.y - 48);
  }
  ctx.restore();
}

function drawTargetLockReticle(
  ctx: CanvasRenderingContext2D,
  localJet: JetRenderEntity,
  target: JetRenderEntity,
  progress: number,
  timeSec: number
): void {
  const locked = progress >= 0.99;
  const distM = Math.round(Math.hypot(target.x - localJet.x, target.y - localJet.y) * 0.8);
  const radius = locked ? 38 : 48 - progress * 10;
  const col = locked ? '#ef4444' : '#f59e0b';

  ctx.save();
  ctx.translate(target.x, target.y);
  // Military corner brackets
  ctx.strokeStyle = col;
  ctx.lineWidth = locked ? 2.8 : 2;
  const b = 10;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * radius * 0.85, sy * (radius * 0.85 - b));
      ctx.lineTo(sx * radius * 0.85, sy * radius * 0.85);
      ctx.lineTo(sx * (radius * 0.85 - b), sy * radius * 0.85);
      ctx.stroke();
    }
  }
  ctx.rotate(locked ? timeSec * 1.1 : timeSec * 0.35);
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.arc(0, 0, radius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = col;
  ctx.fillText(locked ? `LOCK ${distM}M` : `TRK ${distM}M`, target.x, target.y + 56);
  ctx.restore();
}

function drawNextGateChevron(
  ctx: CanvasRenderingContext2D,
  localJet: JetRenderEntity,
  track: JetTrackDef,
  gateIndices: number[]
): void {
  const gIdx = gateIndices[localJet.nextGate % gateIndices.length];
  const pt = track.spline.points[gIdx];
  const dist = Math.hypot(pt.x - localJet.x, pt.y - localJet.y);
  if (dist < 140) return;
  const dir = Math.atan2(pt.y - localJet.y, pt.x - localJet.x);
  ctx.save();
  ctx.translate(localJet.x + Math.cos(dir) * 80, localJet.y + Math.sin(dir) * 80);
  ctx.rotate(dir);
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-6, 7);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-6, -7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderJetRace(r: JetRenderContext): void {
  const {
    ctx,
    width,
    height,
    track,
    jets,
    projectiles,
    pickups,
    localJetId,
    camera,
    particles,
    callouts,
    killFeed,
    lapsTotal,
    raceTime,
    lightningFlash,
    gateIndices,
  } = r;

  drawSkyBackdrop(ctx, track, camera, width, height, raceTime, lightningFlash);

  const baseZoom = camera.zoom;
  const mobileScale = Math.max(0.6, Math.min(1, Math.min(width, height) / 720));
  camera.zoom = baseZoom * mobileScale;
  camera.applyTransform(ctx, width, height);
  camera.zoom = baseZoom;

  const localJet = jets.find((j) => j.id === localJetId) || jets[0];
  drawAerialGates(ctx, track, gateIndices, localJet ? localJet.nextGate : 0, raceTime);

  // Supply crate / tactical drop beacons
  for (const p of pickups) {
    if (!p.active) continue;
    const bob = Math.sin(raceTime * 4 + p.x) * 3;
    const color = p.kind === 'ammo' ? '#f43f5e' : p.kind === 'boost' ? '#38bdf8' : '#10b981';
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.fillStyle = 'rgba(10, 14, 22, 0.72)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    drawRoundRect(ctx, -16, -16, 32, 32, 6);
    ctx.fill();
    ctx.stroke();
    ctx.font = '800 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(p.kind === 'ammo' ? 'MSL' : p.kind === 'boost' ? 'AB+' : 'FIX', 0, 1);
    ctx.restore();
  }

  // Autocannon tracers & homing missiles
  for (const pr of projectiles) {
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.angle);
    if (pr.kind === 'cannon') {
      const tg = ctx.createLinearGradient(-16, 0, 10, 0);
      tg.addColorStop(0, 'rgba(251, 191, 36, 0)');
      tg.addColorStop(1, '#fef08a');
      ctx.fillStyle = tg;
      ctx.fillRect(-16, -1.8, 26, 3.6);
    } else {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-10, -2.5, 18, 5);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(8, -2.6);
      ctx.lineTo(8, 2.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(-11, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  for (const j of jets) {
    drawJetSprite(ctx, j, j.id === localJetId, raceTime);
  }

  if (localJet && localJet.respawnTimer <= 0) {
    drawNextGateChevron(ctx, localJet, track, gateIndices);
    if (localJet.lockTargetId && localJet.lockProgress > 0.05) {
      const target = jets.find((j) => j.id === localJet.lockTargetId && j.respawnTimer <= 0);
      if (target) {
        drawTargetLockReticle(ctx, localJet, target, localJet.lockProgress, raceTime);
      }
    }
  }

  particles.render(ctx);
  callouts.render(ctx);
  camera.restoreTransform(ctx);

  const hasTouch = Boolean(ctx.canvas?.parentElement?.classList.contains('has-touch'));
  const compact = width < 640;

  // Kill / Hit feed
  if (killFeed.length > 0) {
    ctx.save();
    ctx.font = `700 ${compact ? 9 : 11}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    const feedStartY = hasTouch ? (compact ? 142 : 186) : compact ? 54 : 66;
    killFeed.slice(0, compact ? 2 : 4).forEach((item, idx) => {
      const alpha = Math.max(0, Math.min(1, 1 - item.age / 5.5));
      const y = feedStartY + idx * (compact ? 18 : 22);
      const w = ctx.measureText(item.text).width + 14;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(8, 12, 18, 0.78)';
      drawRoundRect(ctx, width - (compact ? 10 : 16) - w, y - 12, w, compact ? 16 : 20, 4);
      ctx.fill();
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, width - (compact ? 17 : 23), y);
    });
    ctx.restore();
  }

  // Pilot HUD
  if (localJet) {
    ctx.save();
    const boxW = compact ? 176 : 260;
    const boxH = compact ? 84 : 112;
    const boxX = compact ? 10 : 18;
    const boxY = hasTouch ? (compact ? 50 : 58) : height - boxH - (compact ? 12 : 18);

    ctx.fillStyle = 'rgba(10, 14, 20, 0.82)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.2;
    drawRoundRect(ctx, boxX, boxY, boxW, boxH, 9);
    ctx.fill();
    ctx.stroke();

    if (compact) {
      ctx.font = '900 18px "Orbitron", sans-serif';
      ctx.fillStyle = '#f59e0b';
      ctx.fillText(ordinalSuffix(localJet.position), boxX + 9, boxY + 23);
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`/${jets.length}  L${Math.min(lapsTotal, localJet.lap)}/${lapsTotal} ${formatRaceTime(raceTime)}`, boxX + 58, boxY + 21);

      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      drawRoundRect(ctx, boxX + 36, boxY + 32, 130, 7, 3);
      ctx.fill();
      ctx.fillStyle = localJet.hp > 40 ? '#10b981' : '#ef4444';
      drawRoundRect(ctx, boxX + 36, boxY + 32, Math.max(0, (localJet.hp / localJet.maxHp) * 130), 7, 3);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('HP', boxX + 10, boxY + 39);

      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      drawRoundRect(ctx, boxX + 36, boxY + 46, 130, 7, 3);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      drawRoundRect(ctx, boxX + 36, boxY + 46, Math.max(0, (localJet.boostMeter / 100) * 130), 7, 3);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('AB', boxX + 10, boxY + 53);

      ctx.fillStyle = localJet.ammo > 0 ? '#fb7185' : '#64748b';
      ctx.fillText(`MSL ${localJet.ammo}/${localJet.maxAmmo}`, boxX + 10, boxY + 72);
      ctx.fillStyle = localJet.rollCooldown <= 0 ? '#38bdf8' : '#94a3b8';
      ctx.fillText(localJet.rollCooldown <= 0 ? 'ROLL OK' : `ROLL ${localJet.rollCooldown.toFixed(1)}s`, boxX + 98, boxY + 72);
    } else {
      ctx.font = '900 30px "Orbitron", sans-serif';
      ctx.fillStyle = '#f59e0b';
      ctx.fillText(ordinalSuffix(localJet.position), boxX + 14, boxY + 36);
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`/ ${jets.length}`, boxX + 94, boxY + 34);

      ctx.font = '700 13px "Orbitron", sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(`LAP ${Math.min(lapsTotal, localJet.lap)}/${lapsTotal}`, boxX + 148, boxY + 24);
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(formatRaceTime(raceTime), boxX + 148, boxY + 40);

      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`HP ${Math.round(localJet.hp)}`, boxX + 14, boxY + 60);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      drawRoundRect(ctx, boxX + 66, boxY + 51, 178, 9, 4);
      ctx.fill();
      ctx.fillStyle = localJet.hp > 40 ? '#10b981' : '#ef4444';
      drawRoundRect(ctx, boxX + 66, boxY + 51, Math.max(0, (localJet.hp / localJet.maxHp) * 178), 9, 4);
      ctx.fill();

      ctx.fillStyle = '#94a3b8';
      ctx.fillText('AB', boxX + 14, boxY + 79);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      drawRoundRect(ctx, boxX + 66, boxY + 70, 178, 9, 4);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      drawRoundRect(ctx, boxX + 66, boxY + 70, Math.max(0, (localJet.boostMeter / 100) * 178), 9, 4);
      ctx.fill();

      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillStyle = localJet.ammo > 0 ? '#fb7185' : '#64748b';
      ctx.fillText(`MSL: ${'◆'.repeat(localJet.ammo)}${'◇'.repeat(Math.max(0, localJet.maxAmmo - localJet.ammo))}`, boxX + 14, boxY + 100);
      ctx.fillStyle = localJet.rollCooldown <= 0 ? '#38bdf8' : '#94a3b8';
      ctx.fillText(
        localJet.rollCooldown <= 0 ? 'ROLL READY' : `ROLL ${localJet.rollCooldown.toFixed(1)}s`,
        boxX + 150,
        boxY + 100
      );
    }
    ctx.restore();
  }

  // Radar Minimap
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
  ctx.fillStyle = 'rgba(10, 14, 20, 0.8)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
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
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
  ctx.lineWidth = compact ? 2 : 3;
  ctx.stroke();

  for (const j of jets) {
    if (j.respawnTimer > 0) continue;
    const isLocal = j.id === localJetId;
    ctx.fillStyle = isLocal ? '#f59e0b' : '#ef4444';
    ctx.beginPath();
    ctx.arc(toMapX(j.x), toMapY(j.y), isLocal ? (compact ? 4 : 5) : 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
