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
  grad.addColorStop(0, track.skyTop);
  grad.addColorStop(1, track.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (track.id === 'orbital-canyon') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    for (let i = 0; i < 65; i++) {
      const sx = (((i * 217 - camera.x * 0.14) % width) + width) % width;
      const sy = (((i * 139 - camera.y * 0.14) % height) + height) % height;
      const r = (i % 3) === 0 ? 2 : 1.2;
      ctx.globalAlpha = 0.35 + ((i * 17) % 10) * 0.06;
      ctx.fillRect(sx, sy, r, r);
    }
    ctx.globalAlpha = 1;
  }

  // Parallax lower terrain / islands / clouds
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(camera.zoom * 0.85, camera.zoom * 0.85);
  ctx.translate(-camera.x * 0.55, -camera.y * 0.55);

  for (const lm of track.landmarks) {
    if (lm.kind === 'cloud') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.arc(lm.x + Math.sin(timeSec * 0.25 + lm.y) * 18, lm.y, lm.radius * 0.75, 0, Math.PI * 2);
      ctx.fill();
    } else if (lm.kind === 'island') {
      ctx.fillStyle = 'rgba(0, 229, 255, 0.11)';
      ctx.beginPath();
      ctx.arc(lm.x, lm.y, lm.radius * 1.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lm.color;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(lm.x, lm.y, lm.radius * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (lm.kind === 'peak') {
      ctx.fillStyle = lm.color;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(lm.x, lm.y - lm.radius);
      ctx.lineTo(lm.x + lm.radius * 0.85, lm.y + lm.radius * 0.7);
      ctx.lineTo(lm.x - lm.radius * 0.85, lm.y + lm.radius * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (lm.kind === 'pylon') {
      ctx.strokeStyle = lm.color;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 3;
      ctx.strokeRect(lm.x - lm.radius * 0.3, lm.y - lm.radius * 0.3, lm.radius * 0.6, lm.radius * 0.6);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();

  if (lightningFlash > 0.01) {
    ctx.fillStyle = `rgba(210, 240, 255, ${lightningFlash * 0.38})`;
    ctx.fillRect(0, 0, width, height);
  }
}

function drawAerialGates(
  ctx: CanvasRenderingContext2D,
  track: JetTrackDef,
  gateIndices: number[],
  nextGateForLocal: number,
  timeSec: number
): void {
  // Subtle racing line guide ribbons connecting gates
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.setLineDash([28, 36]);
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
    const pulse = isNext ? 1 + Math.sin(timeSec * 8) * 0.08 : 1;

    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(angle);
    ctx.scale(pulse, pulse);

    // Glow ring
    ctx.fillStyle = isNext ? track.gateGlow : 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 96, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pylon outer ring
    ctx.strokeStyle = gIdx === 0 ? '#10f5a0' : isNext ? '#ffb703' : track.gateColor;
    ctx.lineWidth = isNext ? 9 : 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 20, 86, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Bright center markers
    ctx.fillStyle = '#fff';
    ctx.fillRect(-5, -92, 10, 10);
    ctx.fillRect(-5, 82, 10, 10);
    ctx.restore();
  });
}

function drawJetSprite(ctx: CanvasRenderingContext2D, jet: JetRenderEntity, isLocal: boolean, timeSec: number): void {
  if (jet.respawnTimer > 0) return;
  const spec = getJetSpec(jet.selectionId);
  const livery = JET_LIVERIES[jet.colorIndex % JET_LIVERIES.length] || [spec.accentColor, spec.secondaryColor];
  const primary = livery[0];
  const secondary = livery[1];

  const rollScale = jet.rolling ? Math.cos(jet.rollTimer * Math.PI * 3.1) : 1 - Math.abs(jet.bank) * 0.3;

  ctx.save();
  ctx.translate(jet.x, jet.y);

  // Altitude drop shadow
  ctx.save();
  ctx.translate(18, 22);
  ctx.rotate(jet.angle);
  ctx.scale(1, Math.max(0.28, Math.abs(rollScale)));
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.lineTo(-14, 24);
  ctx.lineTo(-22, 0);
  ctx.lineTo(-14, -24);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.rotate(jet.angle);

  // Afterburner plumes
  const flameLen = (jet.boosting ? 46 : 22) + Math.random() * 14;
  for (const ey of [-5.5, 5.5]) {
    ctx.fillStyle = jet.boosting ? '#00e5ff' : '#ffb703';
    ctx.beginPath();
    ctx.moveTo(-20, ey - 3.5);
    ctx.lineTo(-20 - flameLen, ey);
    ctx.lineTo(-20, ey + 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(-20, ey - 1.5);
    ctx.lineTo(-20 - flameLen * 0.55, ey);
    ctx.lineTo(-20, ey + 1.5);
    ctx.closePath();
    ctx.fill();
  }

  ctx.save();
  ctx.scale(1, Math.sign(rollScale || 1) * Math.max(0.22, Math.abs(rollScale)));

  // Wings
  ctx.fillStyle = primary;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (spec.wingStyle === 'phantom') {
    // Delta wing
    ctx.moveTo(24, 0);
    ctx.lineTo(-18, 28);
    ctx.lineTo(-24, 10);
    ctx.lineTo(-24, -10);
    ctx.lineTo(-18, -28);
  } else if (spec.wingStyle === 'vanguard') {
    // Wide stealth diamond wing
    ctx.moveTo(30, 0);
    ctx.lineTo(2, 14);
    ctx.lineTo(-12, 30);
    ctx.lineTo(-24, 18);
    ctx.lineTo(-20, 0);
    ctx.lineTo(-24, -18);
    ctx.lineTo(-12, -30);
    ctx.lineTo(2, -14);
  } else {
    // Classic swept falcon fighter
    ctx.moveTo(30, 0);
    ctx.lineTo(4, 9);
    ctx.lineTo(-10, 27);
    ctx.lineTo(-20, 24);
    ctx.lineTo(-14, 9);
    ctx.lineTo(-24, 14);
    ctx.lineTo(-24, -14);
    ctx.lineTo(-14, -9);
    ctx.lineTo(-20, -24);
    ctx.lineTo(-10, -27);
    ctx.lineTo(4, -9);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Fuselage stripe
  ctx.fillStyle = secondary;
  ctx.fillRect(-16, -3, 28, 6);

  // Canopy glass
  ctx.fillStyle = '#090d16';
  ctx.beginPath();
  ctx.ellipse(6, 0, 10, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(8, -1.2, 4.5, 1.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Shield bubble (barrel roll / respawn protection)
  if (jet.rolling || jet.spawnShield > 0) {
    ctx.strokeStyle = jet.rolling ? '#00e5ff' : '#10f5a0';
    ctx.fillStyle = jet.rolling ? 'rgba(0, 229, 255, 0.16)' : 'rgba(16, 245, 160, 0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 34 + Math.sin(timeSec * 18) * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // EMP stun crackle ring
  if (jet.stunTimer > 0) {
    ctx.strokeStyle = '#ffb703';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 31, timeSec * 9, timeSec * 9 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();

  // HP mini-bar & pilot tag
  ctx.save();
  const barW = 40;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(jet.x - barW / 2, jet.y - 40, barW, 5);
  const ratio = Math.max(0, jet.hp / jet.maxHp);
  ctx.fillStyle = ratio > 0.45 ? '#10f5a0' : ratio > 0.25 ? '#ffb703' : '#ff3b6b';
  ctx.fillRect(jet.x - barW / 2, jet.y - 40, barW * ratio, 5);

  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = isLocal ? '#ffb703' : '#f1f5f9';
  ctx.fillText(isLocal ? 'YOU' : jet.name, jet.x, jet.y - 44);
  ctx.restore();
}

function drawTargetLockReticle(
  ctx: CanvasRenderingContext2D,
  target: JetRenderEntity,
  progress: number,
  timeSec: number
): void {
  const locked = progress >= 0.99;
  const radius = locked ? 38 : 48 - progress * 10;
  ctx.save();
  ctx.translate(target.x, target.y);
  ctx.rotate(locked ? timeSec * 1.4 : timeSec * 0.4);
  ctx.strokeStyle = locked ? '#ff3b6b' : '#ffb703';
  ctx.lineWidth = locked ? 3 : 2;
  ctx.strokeRect(-radius * 0.72, -radius * 0.72, radius * 1.44, radius * 1.44);
  ctx.restore();

  ctx.save();
  ctx.translate(target.x, target.y);
  ctx.strokeStyle = locked ? '#ff3b6b' : '#ffb703';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 44, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  ctx.stroke();
  ctx.font = '900 10px "Orbitron", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = locked ? '#ff3b6b' : '#ffb703';
  ctx.fillText(locked ? 'LOCKED!' : 'LOCKING', 0, 56);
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
  ctx.translate(localJet.x + Math.cos(dir) * 76, localJet.y + Math.sin(dir) * 76);
  ctx.rotate(dir);
  ctx.fillStyle = '#ffb703';
  ctx.beginPath();
  ctx.moveTo(10, 0);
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

  camera.applyTransform(ctx, width, height);

  const localJet = jets.find((j) => j.id === localJetId) || jets[0];
  drawAerialGates(ctx, track, gateIndices, localJet ? localJet.nextGate : 0, raceTime);

  // Pickups
  for (const p of pickups) {
    if (!p.active) continue;
    const bob = Math.sin(raceTime * 4 + p.x) * 4;
    const color = p.kind === 'ammo' ? '#ff3b6b' : p.kind === 'boost' ? '#00e5ff' : '#10f5a0';
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '900 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(p.kind === 'ammo' ? 'M+' : p.kind === 'boost' ? 'B+' : 'HP', 0, 1);
    ctx.restore();
  }

  // Projectiles
  for (const pr of projectiles) {
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.angle);
    if (pr.kind === 'cannon') {
      ctx.fillStyle = '#ffdf6b';
      ctx.fillRect(-10, -2.2, 20, 4.4);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-4, -1.2, 12, 2.4);
    } else {
      ctx.fillStyle = '#ff3b6b';
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-9, 4.5);
      ctx.lineTo(-9, -4.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-11, 0, 4, 0, Math.PI * 2);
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
        drawTargetLockReticle(ctx, target, localJet.lockProgress, raceTime);
      }
    }
  }

  particles.render(ctx);
  callouts.render(ctx);
  camera.restoreTransform(ctx);

  const hasTouch = Boolean(ctx.canvas?.parentElement?.classList.contains('has-touch'));

  // Kill / Hit feed top-right
  if (killFeed.length > 0) {
    ctx.save();
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    const feedStartY = hasTouch ? 190 : 66;
    killFeed.slice(0, 4).forEach((item, idx) => {
      const alpha = Math.max(0, Math.min(1, 1 - item.age / 5.5));
      const y = feedStartY + idx * 24;
      const w = ctx.measureText(item.text).width + 18;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(7, 10, 18, 0.78)';
      drawRoundRect(ctx, width - 16 - w, y - 14, w, 20, 4);
      ctx.fill();
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, width - 25, y);
    });
    ctx.restore();
  }

  // Pilot HUD
  if (localJet) {
    ctx.save();
    const boxX = 18;
    const boxY = hasTouch ? 58 : height - 134;
    ctx.fillStyle = 'rgba(9, 13, 22, 0.8)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.5;
    drawRoundRect(ctx, boxX, boxY, 260, 114, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 30px "Orbitron", sans-serif';
    ctx.fillStyle = '#ffb703';
    ctx.fillText(ordinalSuffix(localJet.position), boxX + 14, boxY + 36);
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillStyle = '#8da2c0';
    ctx.fillText(`/ ${jets.length}`, boxX + 94, boxY + 34);

    ctx.font = '700 13px "Orbitron", sans-serif';
    ctx.fillStyle = '#f3f6ff';
    ctx.fillText(`LAP ${Math.min(lapsTotal, localJet.lap)}/${lapsTotal}`, boxX + 148, boxY + 24);
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#00e5ff';
    ctx.fillText(formatRaceTime(raceTime), boxX + 148, boxY + 40);

    // HP Bar
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#8da2c0';
    ctx.fillText(`HP ${Math.round(localJet.hp)}`, boxX + 14, boxY + 60);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    drawRoundRect(ctx, boxX + 66, boxY + 51, 178, 9, 4);
    ctx.fill();
    ctx.fillStyle = localJet.hp > 40 ? '#10f5a0' : '#ff3b6b';
    drawRoundRect(ctx, boxX + 66, boxY + 51, Math.max(0, (localJet.hp / localJet.maxHp) * 178), 9, 4);
    ctx.fill();

    // Boost Bar
    ctx.fillStyle = '#8da2c0';
    ctx.fillText('BOOST', boxX + 14, boxY + 79);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    drawRoundRect(ctx, boxX + 66, boxY + 70, 178, 9, 4);
    ctx.fill();
    ctx.fillStyle = '#00e5ff';
    drawRoundRect(ctx, boxX + 66, boxY + 70, Math.max(0, (localJet.boostMeter / 100) * 178), 9, 4);
    ctx.fill();

    // Missiles & Shield Roll Cooldown
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillStyle = localJet.ammo > 0 ? '#ff6b8f' : '#64748b';
    ctx.fillText(`MSL: ${'◆'.repeat(localJet.ammo)}${'◇'.repeat(Math.max(0, localJet.maxAmmo - localJet.ammo))}`, boxX + 14, boxY + 101);
    ctx.fillStyle = localJet.rollCooldown <= 0 ? '#00e5ff' : '#8da2c0';
    ctx.fillText(
      localJet.rollCooldown <= 0 ? 'ROLL READY' : `ROLL ${localJet.rollCooldown.toFixed(1)}s`,
      boxX + 150,
      boxY + 101
    );

    ctx.restore();
  }

  // Radar Minimap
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
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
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
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();

  for (const j of jets) {
    if (j.respawnTimer > 0) continue;
    const isLocal = j.id === localJetId;
    ctx.fillStyle = isLocal ? '#ffb703' : '#ff3b6b';
    ctx.beginPath();
    ctx.arc(toMapX(j.x), toMapY(j.y), isLocal ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
