import type { Camera2D } from '../../engine/camera';
import { drawRoundRect, FloatingTextManager } from '../../engine/canvasUtils';
import type { ParticleSystem } from '../../engine/particles';
import type { FightArenaDef } from './arenas';
import { getFighterSpec } from './roster';

export type FighterAction =
  | 'idle'
  | 'walk'
  | 'light_startup'
  | 'light_active'
  | 'light_recovery'
  | 'heavy_startup'
  | 'heavy_active'
  | 'heavy_recovery'
  | 'block'
  | 'dodge'
  | 'stun'
  | 'exhausted'
  | 'knockdown'
  | 'rising'
  | 'ko';

export interface FighterRenderState {
  id: string;
  name: string;
  selectionId: string;
  side: 0 | 1;
  isMirror: boolean;
  x: number;
  hp: number;
  maxHp: number;
  displayHp: number;
  stamina: number;
  facing: 1 | -1;
  action: FighterAction;
  actionTimer: number;
  actionDuration: number;
  iFrameTimer: number;
  counterTimer: number;
  roundKnockdowns: number;
  totalKnockdowns: number;
  parryFlash: number;
  hitFlash: number;
}

export interface FightRenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  arena: FightArenaDef;
  f1: FighterRenderState;
  f2: FighterRenderState;
  camera: Camera2D;
  particles: ParticleSystem;
  callouts: FloatingTextManager;
  round: number;
  totalRounds: number;
  roundTimer: number;
  refCount: number;
  bannerText: string;
  timeSec: number;
  localPlayerId: string;
  isSpectator: boolean;
}

function drawArenaBackground(
  ctx: CanvasRenderingContext2D,
  arena: FightArenaDef,
  floorY: number,
  timeSec: number
): void {
  // Deep arena rafters
  const grad = ctx.createLinearGradient(0, -450, 0, floorY + 260);
  grad.addColorStop(0, arena.crowdBg);
  grad.addColorStop(0.55, '#131b2d');
  grad.addColorStop(1, '#070a12');
  ctx.fillStyle = grad;
  ctx.fillRect(-900, -500, 1800, 1000);

  // Crowd silhouettes
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  for (let x = -560; x <= 560; x += 28) {
    const bob = Math.sin(timeSec * 2.3 + x * 0.1) * 3;
    const h = 44 + ((Math.abs(x * 13) % 18));
    ctx.beginPath();
    ctx.arc(x, floorY - 125 - h * 0.4 + bob, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x - 13, floorY - 125 - h * 0.25 + bob, 26, h);
  }

  // Camera flashbulbs in crowd
  for (let i = 0; i < 6; i++) {
    const phase = Math.sin(timeSec * (2.5 + i * 0.7) + i * 4.1);
    if (phase > 0.96) {
      const fx = -430 + i * 170;
      const fy = floorY - 150 - (i % 2) * 28;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.arc(fx, fy, 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Overhead spotlights
  for (const sx of [-260, 0, 260]) {
    const sg = ctx.createLinearGradient(sx, -320, sx, floorY + 20);
    sg.addColorStop(0, arena.spotlightColor);
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(sx - 28, -320);
    ctx.lineTo(sx + 28, -320);
    ctx.lineTo(sx + 170, floorY + 20);
    ctx.lineTo(sx - 170, floorY + 20);
    ctx.closePath();
    ctx.fill();
  }

  if (arena.id === 'octagon') {
    // Chain-link steel cage wall backdrop
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1.5;
    for (let x = -460; x <= 460; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, floorY - 220);
      ctx.lineTo(x + 90, floorY - 10);
      ctx.moveTo(x, floorY - 220);
      ctx.lineTo(x - 90, floorY - 10);
      ctx.stroke();
    }
    // Cage top rail & corner posts
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-460, floorY - 228, 920, 12);
    for (const px of [-445, -220, 220, 445]) {
      ctx.fillStyle = px < 0 ? '#1e293b' : '#1e293b';
      ctx.fillRect(px - 10, floorY - 228, 20, 232);
      ctx.fillStyle = px === -445 ? '#ff3b6b' : px === 445 ? '#00e5ff' : '#334155';
      ctx.fillRect(px - 8, floorY - 210, 16, 180);
    }
    ctx.restore();
  } else {
    // Classic squared-circle boxing ring ropes & turnbuckles
    for (const py of [-185, -135, -85]) {
      ctx.strokeStyle = py === -185 ? '#ff3b6b' : py === -135 ? '#f8fafc' : '#00c2ff';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-455, floorY + py);
      ctx.lineTo(455, floorY + py);
      ctx.stroke();
    }
    for (const [px, col] of [
      [-455, '#dc2626'],
      [455, '#0284c7'],
    ] as const) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px - 10, floorY - 215, 20, 220);
      ctx.fillStyle = col;
      ctx.fillRect(px - 14, floorY - 196, 28, 26);
      ctx.fillRect(px - 14, floorY - 146, 28, 26);
      ctx.fillRect(px - 14, floorY - 96, 28, 26);
    }
  }

  // Canvas fighting mat
  const matGrad = ctx.createLinearGradient(0, floorY - 28, 0, floorY + 120);
  matGrad.addColorStop(0, '#2a374f');
  matGrad.addColorStop(0.25, arena.matColor);
  matGrad.addColorStop(1, '#0e1421');
  ctx.fillStyle = matGrad;
  ctx.beginPath();
  ctx.moveTo(-485, floorY - 18);
  ctx.lineTo(485, floorY - 18);
  ctx.lineTo(570, floorY + 120);
  ctx.lineTo(-570, floorY + 120);
  ctx.closePath();
  ctx.fill();

  // Center emblem stripe
  ctx.strokeStyle = arena.matAccent;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, floorY + 28, 120, 26, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Front apron trim
  ctx.fillStyle = arena.trimColor;
  ctx.fillRect(-570, floorY + 116, 1140, 22);
}

function drawFighterSprite(
  ctx: CanvasRenderingContext2D,
  f: FighterRenderState,
  floorY: number,
  timeSec: number
): void {
  const spec = getFighterSpec(f.selectionId);
  const shorts = f.isMirror ? spec.altShortsColor : spec.shortsColor;
  const glove = f.isMirror ? spec.altGloveColor : spec.gloveColor;
  const bob = Math.sin(timeSec * 8 + f.side * 2) * (f.action === 'idle' ? 3 : 5);
  const isDown = f.action === 'knockdown' || f.action === 'ko';
  const isCrouch = f.action === 'dodge' && spec.id === 'tyson';
  const leanBack = f.action === 'stun' || f.action === 'hit' as string;
  const punchExt =
    f.action === 'light_active'
      ? 1.0
      : f.action === 'heavy_active'
      ? 1.25
      : f.action === 'light_startup' || f.action === 'heavy_startup'
      ? -0.25
      : 0;

  ctx.save();
  ctx.translate(f.x, floorY + 22);

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 4, isDown ? 72 : 42, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  if (f.iFrameTimer > 0) {
    ctx.globalAlpha = 0.72;
  }

  ctx.scale(f.facing, 1);

  if (isDown) {
    ctx.rotate(-Math.PI * 0.48);
    ctx.translate(22, -28);
  } else {
    const crouchY = isCrouch ? 24 : 0;
    const tilt =
      f.action === 'heavy_active'
        ? 0.2
        : f.action === 'light_active'
        ? 0.08
        : f.action === 'dodge'
        ? -0.14
        : leanBack
        ? -0.22
        : 0;
    ctx.translate(0, crouchY + bob);
    ctx.rotate(tilt);
  }

  // Counter-ready golden aura
  if (f.counterTimer > 0) {
    ctx.strokeStyle = 'rgba(255, 183, 3, 0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -84, 56, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Boots & legs
  const stride = f.action === 'walk' ? Math.sin(timeSec * 16) * 10 : 0;
  ctx.fillStyle = spec.skinTone;
  ctx.fillRect(-26 + stride, -62, 18, 46);
  ctx.fillRect(10 - stride, -62, 18, 46);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-28 + stride, -22, 24, 22);
  ctx.fillRect(8 - stride, -22, 24, 22);

  // Boxing Shorts
  ctx.fillStyle = shorts;
  drawRoundRect(ctx, -32, -88, 64, 38, 6);
  ctx.fill();
  ctx.fillStyle = f.side === 0 ? '#ff3b6b' : '#00e5ff';
  ctx.fillRect(-32, -88, 64, 8);

  // Torso (Tyson wider/stockier, Ali taller/longer)
  const torsoW = spec.id === 'tyson' ? 68 : 56;
  const torsoH = spec.id === 'tyson' ? 62 : 72;
  const torsoTop = -88 - torsoH + 4;
  ctx.fillStyle = f.hitFlash > 0 ? '#ffffff' : spec.skinTone;
  drawRoundRect(ctx, -torsoW / 2, torsoTop, torsoW, torsoH, 12);
  ctx.fill();

  // Pectoral / shoulder shading
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.fillRect(-torsoW / 2 + 8, torsoTop + 26, torsoW - 16, 4);

  // Head
  const headY = torsoTop - 22;
  ctx.fillStyle = f.hitFlash > 0 ? '#ffffff' : spec.skinTone;
  ctx.beginPath();
  ctx.arc(4, headY, spec.id === 'tyson' ? 21 : 19, 0, Math.PI * 2);
  ctx.fill();

  // Hair silhouette
  ctx.fillStyle = '#111827';
  if (spec.id === 'tyson') {
    ctx.beginPath();
    ctx.arc(2, headY - 6, 18, Math.PI, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(2, headY - 7, 17, Math.PI * 0.9, Math.PI * 2.05);
    ctx.fill();
  }

  // Intense brow/eyes
  ctx.fillStyle = '#0a0e17';
  ctx.fillRect(10, headY - 3, 6, 4);

  // Rear & Lead Gloves + Dynamic Strike Extension
  const isBlocking = f.action === 'block';
  const baseLeadX = isBlocking ? 28 : 34;
  const baseLeadY = isBlocking ? headY + 4 : torsoTop + 14;
  const reachFactor = spec.reach * 0.72;
  const strikeX = baseLeadX + punchExt * reachFactor;
  const strikeY =
    f.action === 'heavy_active'
      ? headY + 2
      : f.action === 'light_active'
      ? headY + 8
      : baseLeadY;

  // Motion arc trail on active punch
  if (f.action === 'light_active' || f.action === 'heavy_active') {
    ctx.save();
    ctx.strokeStyle = f.action === 'heavy_active' ? '#ffb703' : '#00e5ff';
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = f.action === 'heavy_active' ? 14 : 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (f.action === 'heavy_active' && spec.id === 'tyson') {
      ctx.arc(26, torsoTop + 26, reachFactor * 0.95, 0.55, -0.85, true);
    } else {
      ctx.moveTo(14, strikeY);
      ctx.lineTo(strikeX + 12, strikeY);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Forearm to lead glove
  ctx.strokeStyle = spec.skinTone;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(12, torsoTop + 20);
  ctx.lineTo(strikeX, strikeY);
  ctx.stroke();

  // Rear guard glove
  ctx.fillStyle = glove;
  ctx.beginPath();
  ctx.arc(isBlocking ? 18 : -10, isBlocking ? headY + 10 : torsoTop + 16, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Lead punch glove
  ctx.fillStyle = f.action === 'heavy_active' ? '#ffb703' : glove;
  ctx.beginPath();
  ctx.arc(strikeX, strikeY, f.action === 'heavy_active' ? 20 : 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Block shield arc
  if (isBlocking) {
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(16, headY + 18, 42, -0.95, 0.95);
    ctx.stroke();
  }

  // Parry gold burst
  if (f.parryFlash > 0) {
    ctx.strokeStyle = '#ffb703';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(24, headY + 10, 52 + (1 - f.parryFlash) * 28, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawFightHud(
  ctx: CanvasRenderingContext2D,
  width: number,
  f1: FighterRenderState,
  f2: FighterRenderState,
  round: number,
  totalRounds: number,
  roundTimer: number,
  refCount: number,
  bannerText: string
): void {
  const padX = Math.max(16, Math.min(48, width * 0.04));
  const barW = Math.min(390, (width - padX * 2 - 118) / 2);
  const topY = 58;

  ctx.save();

  // Round Timer Center Box
  const centerX = width / 2;
  ctx.fillStyle = 'rgba(9, 13, 22, 0.9)';
  ctx.strokeStyle = '#ffb703';
  ctx.lineWidth = 2;
  drawRoundRect(ctx, centerX - 48, topY - 4, 96, 56, 8);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ffb703';
  ctx.fillText(`RND ${round}/${totalRounds}`, centerX, topY + 11);
  ctx.font = '900 28px "Orbitron", sans-serif';
  ctx.fillStyle = roundTimer <= 10 ? '#ff3b6b' : '#ffffff';
  ctx.fillText(`${Math.ceil(Math.max(0, roundTimer))}`, centerX, topY + 42);

  // Fighter 1 (Left)
  const f1X = centerX - 58 - barW;
  ctx.textAlign = 'left';
  ctx.font = '800 14px "Orbitron", sans-serif';
  ctx.fillStyle = '#ff6b8f';
  ctx.fillText(f1.name, f1X, topY - 6);
  ctx.textAlign = 'right';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ffb703';
  ctx.fillText(`KD ${'★'.repeat(f1.totalKnockdowns)}`, centerX - 58, topY - 6);

  // HP Bar F1 (drains right-to-left)
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  drawRoundRect(ctx, f1X, topY + 2, barW, 22, 5);
  ctx.fill();
  const f1TrailW = Math.max(0, (f1.displayHp / f1.maxHp) * barW);
  ctx.fillStyle = '#ffb703';
  drawRoundRect(ctx, f1X + (barW - f1TrailW), topY + 2, f1TrailW, 22, 5);
  ctx.fill();
  const f1W = Math.max(0, (f1.hp / f1.maxHp) * barW);
  ctx.fillStyle = f1.hp > 30 ? '#ff3b6b' : '#ff1744';
  drawRoundRect(ctx, f1X + (barW - f1W), topY + 2, f1W, 22, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.5;
  drawRoundRect(ctx, f1X, topY + 2, barW, 22, 5);
  ctx.stroke();

  // Stamina Bar F1
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  drawRoundRect(ctx, f1X + barW * 0.15, topY + 28, barW * 0.85, 8, 4);
  ctx.fill();
  const s1W = Math.max(0, (f1.stamina / 100) * barW * 0.85);
  ctx.fillStyle = f1.action === 'exhausted' ? '#64748b' : '#00e5ff';
  drawRoundRect(ctx, f1X + barW - s1W, topY + 28, s1W, 8, 4);
  ctx.fill();

  // Fighter 2 (Right)
  const f2X = centerX + 58;
  ctx.textAlign = 'right';
  ctx.font = '800 14px "Orbitron", sans-serif';
  ctx.fillStyle = '#00e5ff';
  ctx.fillText(f2.name, f2X + barW, topY - 6);
  ctx.textAlign = 'left';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ffb703';
  ctx.fillText(`KD ${'★'.repeat(f2.totalKnockdowns)}`, f2X, topY - 6);

  // HP Bar F2 (drains left-to-right)
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  drawRoundRect(ctx, f2X, topY + 2, barW, 22, 5);
  ctx.fill();
  const f2TrailW = Math.max(0, (f2.displayHp / f2.maxHp) * barW);
  ctx.fillStyle = '#ffb703';
  drawRoundRect(ctx, f2X, topY + 2, f2TrailW, 22, 5);
  ctx.fill();
  const f2W = Math.max(0, (f2.hp / f2.maxHp) * barW);
  ctx.fillStyle = f2.hp > 30 ? '#00c2ff' : '#ff1744';
  drawRoundRect(ctx, f2X, topY + 2, f2W, 22, 5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.5;
  drawRoundRect(ctx, f2X, topY + 2, barW, 22, 5);
  ctx.stroke();

  // Stamina Bar F2
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  drawRoundRect(ctx, f2X, topY + 28, barW * 0.85, 8, 4);
  ctx.fill();
  const s2W = Math.max(0, (f2.stamina / 100) * barW * 0.85);
  ctx.fillStyle = f2.action === 'exhausted' ? '#64748b' : '#10f5a0';
  drawRoundRect(ctx, f2X, topY + 28, s2W, 8, 4);
  ctx.fill();

  // Referee count or center KO / Knockdown banner
  if (refCount > 0) {
    ctx.textAlign = 'center';
    ctx.font = '900 72px "Orbitron", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(`${refCount}`, centerX, 230);
    ctx.fillStyle = '#ffb703';
    ctx.fillText(`${refCount}`, centerX, 230);
  }

  if (bannerText) {
    ctx.textAlign = 'center';
    ctx.font = '900 36px "Orbitron", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.strokeText(bannerText, centerX, 168);
    ctx.fillStyle = '#ffb703';
    ctx.fillText(bannerText, centerX, 168);
  }

  ctx.restore();
}

export function renderUfcFight(r: FightRenderContext): void {
  const { ctx, width, height, arena, f1, f2, camera, particles, callouts, round, totalRounds, roundTimer, refCount, bannerText, timeSec } = r;

  ctx.fillStyle = arena.crowdBg;
  ctx.fillRect(0, 0, width, height);

  const floorY = 120;
  camera.applyTransform(ctx, width, height);
  drawArenaBackground(ctx, arena, floorY, timeSec);

  // Draw active striker on top
  const first = f1.action.includes('active') ? f2 : f1;
  const second = first === f1 ? f2 : f1;
  drawFighterSprite(ctx, first, floorY, timeSec);
  drawFighterSprite(ctx, second, floorY, timeSec);

  particles.render(ctx);
  callouts.render(ctx);
  camera.restoreTransform(ctx);

  drawFightHud(ctx, width, f1, f2, round, totalRounds, roundTimer, refCount, bannerText);
}
