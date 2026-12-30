import type { Camera2D } from '../../engine/camera';
import { drawRoundRect, FloatingTextManager } from '../../engine/canvasUtils';
import type { ParticleSystem } from '../../engine/particles';
import { getFightMatPattern } from '../../engine/textures';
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
  | 'kick_startup'
  | 'kick_active'
  | 'kick_recovery'
  | 'double_startup'
  | 'double_hit1'
  | 'double_mid'
  | 'double_hit2'
  | 'double_recovery'
  | 'dive_startup'
  | 'dive_active'
  | 'dive_recovery'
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

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  const r = Math.min(255, Math.max(0, Math.round(((num >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((num >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((num & 255) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Draws a tapered, shaded anatomical limb capsule between two joint points.
 */
function drawLimbSegment(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r1: number,
  r2: number,
  baseColor: string,
  highlightColor: string,
  shadowColor: string
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  const grad = ctx.createLinearGradient(
    (x1 + x2) * 0.5 + nx * r1,
    (y1 + y2) * 0.5 + ny * r1,
    (x1 + x2) * 0.5 - nx * r1,
    (y1 + y2) * 0.5 - ny * r1
  );
  grad.addColorStop(0, highlightColor);
  grad.addColorStop(0.55, baseColor);
  grad.addColorStop(1, shadowColor);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
  ctx.lineTo(x2 + nx * r2, y2 + ny * r2);
  ctx.arc(x2, y2, r2, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
  ctx.lineTo(x1 - nx * r1, y1 - ny * r1);
  ctx.arc(x1, y1, r1, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(10, 12, 16, 0.08)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function drawArenaBackground(
  ctx: CanvasRenderingContext2D,
  arena: FightArenaDef,
  floorY: number,
  timeSec: number
): void {
  // Deep realistic arena bowl gradient
  const grad = ctx.createLinearGradient(0, -480, 0, floorY + 260);
  grad.addColorStop(0, '#06080d');
  grad.addColorStop(0.45, arena.id === 'octagon' ? '#12151c' : '#181115');
  grad.addColorStop(1, '#05070a');
  ctx.fillStyle = grad;
  ctx.fillRect(-1000, -520, 2000, 1100);

  // Upper tier arena truss & light rigs
  ctx.fillStyle = '#1b2029';
  ctx.fillRect(-520, floorY - 335, 1040, 12);
  for (const lx of [-300, -100, 100, 300]) {
    ctx.fillStyle = '#0c1016';
    ctx.fillRect(lx - 20, floorY - 328, 40, 16);
    ctx.fillStyle = 'rgba(255, 245, 215, 0.9)';
    ctx.fillRect(lx - 14, floorY - 314, 28, 4);
  }

  // Multi-tier depth-shaded arena audience
  for (let tier = 0; tier < 3; tier++) {
    const ty = floorY - 195 + tier * 24;
    const alpha = 0.25 + tier * 0.14;
    ctx.fillStyle = `rgba(6, 9, 14, ${alpha})`;
    for (let x = -560; x <= 560; x += 22) {
      const hash = Math.abs(Math.sin(x * 0.17 + tier * 3.1));
      const bob = Math.sin(timeSec * 2.1 + x * 0.08 + tier) * 2.2;
      const headY = ty - 22 - hash * 12 + bob;
      ctx.beginPath();
      ctx.arc(x, headY, 6.5 + tier * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x, headY + 18, 10 + tier, 14, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }
  }

  // Camera flashbulbs in dark crowd
  for (let i = 0; i < 8; i++) {
    const phase = Math.sin(timeSec * (2.6 + i * 0.57) + i * 3.7);
    if (phase > 0.965) {
      const fx = -450 + i * 128;
      const fy = floorY - 165 - (i % 3) * 18;
      const fg = ctx.createRadialGradient(fx, fy, 1, fx, fy, 16);
      fg.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      fg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(fx, fy, 16, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Volumetric overhead spotlight cones
  for (const sx of [-280, 0, 280]) {
    const sg = ctx.createLinearGradient(sx, floorY - 315, sx, floorY + 60);
    sg.addColorStop(0, arena.id === 'octagon' ? 'rgba(255, 240, 210, 0.16)' : 'rgba(215, 238, 255, 0.15)');
    sg.addColorStop(0.6, 'rgba(255, 240, 210, 0.05)');
    sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(sx - 24, floorY - 315);
    ctx.lineTo(sx + 24, floorY - 315);
    ctx.lineTo(sx + 195, floorY + 60);
    ctx.lineTo(sx - 195, floorY + 60);
    ctx.closePath();
    ctx.fill();
  }

  if (arena.id === 'octagon') {
    // Authentic darkened steel chain-link cage wall
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 14, 0.32)';
    ctx.fillRect(-470, floorY - 235, 940, 225);
    ctx.strokeStyle = 'rgba(180, 192, 208, 0.22)';
    ctx.lineWidth = 1.1;
    for (let x = -470; x <= 470; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, floorY - 228);
      ctx.lineTo(x + 84, floorY - 12);
      ctx.moveTo(x, floorY - 228);
      ctx.lineTo(x - 84, floorY - 12);
      ctx.stroke();
    }
    // Black padded top rail
    ctx.fillStyle = '#0e1116';
    ctx.fillRect(-476, floorY - 238, 952, 16);
    ctx.fillStyle = '#2d333d';
    ctx.fillRect(-476, floorY - 238, 952, 4);
    // Steel stanchion corner posts + taped corner pads
    for (const px of [-460, -210, 210, 460]) {
      ctx.fillStyle = '#11151b';
      ctx.fillRect(px - 12, floorY - 240, 24, 232);
      const padColor = px === -460 ? '#b91c1c' : px === 460 ? '#1d4ed8' : '#1f2630';
      ctx.fillStyle = padColor;
      ctx.fillRect(px - 9, floorY - 216, 18, 186);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(px - 6, floorY - 216, 4, 186);
    }
    ctx.restore();
  } else {
    // Realistic tensioned boxing ring ropes & chrome turnbuckles
    for (const [py, col] of [
      [-196, '#991b1b'],
      [-142, '#e2e8f0'],
      [-88, '#1e3a8a'],
    ] as const) {
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(-465, floorY + py + 3);
      ctx.lineTo(465, floorY + py + 3);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-465, floorY + py);
      ctx.lineTo(465, floorY + py);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-465, floorY + py - 1.5);
      ctx.lineTo(465, floorY + py - 1.5);
      ctx.stroke();
    }
    for (const [px, col] of [
      [-465, '#b91c1c'],
      [465, '#1d4ed8'],
    ] as const) {
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(px - 12, floorY - 228, 24, 224);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(px - 10, floorY - 200, 20, 8);
      ctx.fillRect(px - 10, floorY - 146, 20, 8);
      ctx.fillRect(px - 10, floorY - 92, 20, 8);
      ctx.fillStyle = col;
      ctx.fillRect(px - 14, floorY - 208, 28, 24);
      ctx.fillRect(px - 14, floorY - 154, 28, 24);
      ctx.fillRect(px - 14, floorY - 100, 28, 24);
    }
  }

  // Woven canvas mat with procedural fabric texture
  const matPat = getFightMatPattern(ctx, arena.id);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-492, floorY - 18);
  ctx.lineTo(492, floorY - 18);
  ctx.lineTo(590, floorY + 130);
  ctx.lineTo(-590, floorY + 130);
  ctx.closePath();
  ctx.fillStyle = matPat || arena.matColor;
  ctx.fill();

  // Warm overhead spotlight pool on center canvas
  const floorSpot = ctx.createRadialGradient(0, floorY + 28, 30, 0, floorY + 28, 420);
  floorSpot.addColorStop(0, 'rgba(255, 244, 224, 0.16)');
  floorSpot.addColorStop(0.5, 'rgba(255, 244, 224, 0.04)');
  floorSpot.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
  ctx.fillStyle = floorSpot;
  ctx.fill();

  // Center promotion crest lines
  ctx.strokeStyle = arena.id === 'octagon' ? 'rgba(255, 255, 255, 0.12)' : 'rgba(217, 155, 10, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, floorY + 32, 138, 28, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Canvas apron edge
  ctx.fillStyle = arena.id === 'octagon' ? '#0f131a' : '#4a121b';
  ctx.fillRect(-590, floorY + 124, 1180, 26);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.fillRect(-590, floorY + 124, 1180, 2);
}

function drawGlove(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  radius: number,
  color: string,
  isMma: boolean,
  isLead: boolean
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // Taped wrist cuff
  ctx.fillStyle = '#e5e7eb';
  drawRoundRect(ctx, -radius * 1.15, -radius * 0.58, radius * 0.72, radius * 1.16, 2);
  ctx.fill();
  // Leather glove body
  const gg = ctx.createRadialGradient(-radius * 0.2, -radius * 0.35, 2, 0, 0, radius * 1.2);
  gg.addColorStop(0, shadeHex(color, 1.38));
  gg.addColorStop(0.65, color);
  gg.addColorStop(1, shadeHex(color, 0.48));
  ctx.fillStyle = gg;
  if (isMma) {
    // Compact 4oz MMA glove
    drawRoundRect(ctx, -radius * 0.55, -radius * 0.68, radius * 1.35, radius * 1.36, 6);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.fillRect(radius * 0.42, -radius * 0.65, radius * 0.3, radius * 1.3);
  } else {
    // Classic laced heavyweight leather boxing glove
    ctx.beginPath();
    ctx.ellipse(radius * 0.12, 0, radius * 1.05, radius * 0.86, 0, 0, Math.PI * 2);
    ctx.fill();
    // Specular leather highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.ellipse(radius * 0.18, -radius * 0.32, radius * 0.48, radius * 0.22, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = isLead ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

function drawFighterSprite(
  ctx: CanvasRenderingContext2D,
  f: FighterRenderState,
  floorY: number,
  timeSec: number,
  arenaId: 'octagon' | 'ring'
): void {
  const spec = getFighterSpec(f.selectionId);
  const isMma = arenaId === 'octagon';
  const shorts = f.isMirror ? spec.altShortsColor : spec.shortsColor;
  const gloveCol = f.isMirror ? spec.altGloveColor : spec.gloveColor;

  const skinBase = f.hitFlash > 0 ? '#f8d7c4' : spec.skinTone;
  const skinLight = f.hitFlash > 0 ? '#ffffff' : shadeHex(spec.skinTone, 1.3);
  const skinDark = f.hitFlash > 0 ? '#d8a58d' : shadeHex(spec.skinTone, 0.56);

  const isTyson = spec.id === 'tyson';
  const torsoH = isTyson ? 68 : 78;
  const shoulderW = isTyson ? 22 : 19;
  const bob = Math.sin(timeSec * (isTyson ? 9.5 : 7.5) + f.side * 2.1) * (f.action === 'idle' ? 3 : 4.5);

  const isDown = f.action === 'knockdown' || f.action === 'ko';
  const isRising = f.action === 'rising';
  const isDive = f.action === 'dive_active';
  const isKickActive = f.action === 'kick_active';
  const isKickStart = f.action === 'kick_startup';
  const isDouble1 = f.action === 'double_hit1';
  const isDouble2 = f.action === 'double_hit2';
  const isLight = f.action === 'light_active';
  const isHeavy = f.action === 'heavy_active';
  const isBlock = f.action === 'block';
  const isDodge = f.action === 'dodge';
  const isStun = f.action === 'stun';

  ctx.save();
  ctx.translate(f.x, floorY + 26);

  // Realistic soft ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.beginPath();
  ctx.ellipse(
    isDive ? 8 * f.facing : 0,
    4,
    isDown ? 78 : isDive ? 68 : isKickActive ? 54 : 40,
    isDive ? 10 : 12,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  if (f.iFrameTimer > 0) {
    ctx.globalAlpha = 0.82;
  }

  ctx.scale(f.facing, 1);

  // Overall pose root transform (hip / pelvis)
  let hipX = 0;
  let hipY = -88 + bob;
  let torsoLean = 0.1;

  if (isDown) {
    hipX = -16;
    hipY = -16;
    torsoLean = -1.48;
  } else if (isRising) {
    hipY = -46;
    torsoLean = 0.45;
  } else if (isDive) {
    // Athletic horizontal airborne flying lunge / Superman dive!
    hipX = -12;
    hipY = -74;
    torsoLean = 1.18;
  } else if (f.action === 'dive_startup') {
    hipY = -66;
    torsoLean = 0.4;
  } else if (isDodge) {
    hipY = isTyson ? -62 : -76;
    torsoLean = isTyson ? 0.36 : -0.22;
  } else if (isKickActive) {
    hipY = -92;
    torsoLean = -0.34;
  } else if (isKickStart) {
    hipY = -86;
    torsoLean = -0.14;
  } else if (isHeavy || isDouble2) {
    torsoLean = 0.24;
  } else if (isLight || isDouble1) {
    torsoLean = 0.14;
  } else if (isStun) {
    torsoLean = -0.28;
  }

  // Footwork stride offsets
  const stride = f.action === 'walk' ? Math.sin(timeSec * 16) * 14 : 0;

  // ========== LEGS ==========
  const rearHipX = hipX - 10;
  const leadHipX = hipX + 10;
  let rearKneeX = rearHipX - 8 - stride * 0.5;
  let rearKneeY = hipY + 42;
  let rearFootX = rearHipX - 24 - stride;
  let rearFootY = 0;

  let leadKneeX = leadHipX + 12 + stride * 0.5;
  let leadKneeY = hipY + 40;
  let leadFootX = leadHipX + 24 + stride;
  let leadFootY = 0;

  if (isDown) {
    rearKneeX = hipX - 42;
    rearKneeY = -10;
    rearFootX = hipX - 74;
    rearFootY = -6;
    leadKneeX = hipX - 26;
    leadKneeY = -20;
    leadFootX = hipX - 62;
    leadFootY = -4;
  } else if (isDive) {
    rearKneeX = hipX - 38;
    rearKneeY = hipY - 4;
    rearFootX = hipX - 76;
    rearFootY = hipY - 12;
    leadKneeX = hipX - 28;
    leadKneeY = hipY + 12;
    leadFootX = hipX - 62;
    leadFootY = hipY + 6;
  } else if (isKickStart) {
    // Chambered kicking leg
    leadKneeX = hipX + 34;
    leadKneeY = hipY - 12;
    leadFootX = hipX + 18;
    leadFootY = hipY + 14;
    rearFootX = hipX - 6;
  } else if (isKickActive) {
    // Full extended roundhouse / head kick!
    const kickLen = spec.reach * 1.02;
    leadKneeX = hipX + kickLen * 0.52;
    leadKneeY = hipY - 30;
    leadFootX = hipX + kickLen;
    leadFootY = hipY - 44;
    rearKneeX = hipX - 6;
    rearKneeY = hipY + 44;
    rearFootX = hipX - 10;
    rearFootY = 0;
  }

  // Draw rear leg
  drawLimbSegment(ctx, rearHipX, hipY, rearKneeX, rearKneeY, 12.5, 9.5, skinBase, skinLight, skinDark);
  drawLimbSegment(ctx, rearKneeX, rearKneeY, rearFootX, rearFootY - 6, 9, 6.5, skinBase, skinLight, skinDark);
  // Rear boot or bare taped foot
  ctx.fillStyle = isMma ? '#e5e7eb' : '#111827';
  drawRoundRect(ctx, rearFootX - 8, rearFootY - 14, 22, 14, 4);
  ctx.fill();

  // Motion streak for high kick
  if (isKickActive) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 220, 140, 0.52)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(hipX + 12, hipY - 4, spec.reach * 0.88, 0.35, -0.46, true);
    ctx.stroke();
    ctx.restore();
  }

  // Draw lead leg
  drawLimbSegment(ctx, leadHipX, hipY, leadKneeX, leadKneeY, 13, 10, skinBase, skinLight, skinDark);
  drawLimbSegment(ctx, leadKneeX, leadKneeY, leadFootX, leadFootY - 6, 9.5, 6.8, skinBase, skinLight, skinDark);
  ctx.fillStyle = isMma ? '#e5e7eb' : '#111827';
  if (isKickActive) {
    ctx.save();
    ctx.translate(leadFootX, leadFootY - 4);
    ctx.rotate(-0.42);
    drawRoundRect(ctx, -6, -8, 22, 13, 5);
    ctx.fill();
    ctx.restore();
  } else {
    drawRoundRect(ctx, leadFootX - 8, leadFootY - 14, 22, 14, 4);
    ctx.fill();
  }

  // ========== TORSO & HEAD ==========
  ctx.save();
  ctx.translate(hipX, hipY);
  ctx.rotate(torsoLean);

  // Shorts with fabric shading & waistband
  const sg = ctx.createLinearGradient(-22, -14, 22, 18);
  sg.addColorStop(0, shadeHex(shorts, 1.3));
  sg.addColorStop(0.6, shorts);
  sg.addColorStop(1, shadeHex(shorts, 0.55));
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.moveTo(-22, -10);
  ctx.lineTo(22, -10);
  ctx.lineTo(26, 26);
  ctx.lineTo(4, 26);
  ctx.lineTo(0, 12);
  ctx.lineTo(-4, 26);
  ctx.lineTo(-26, 26);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Satin waistband trim
  ctx.fillStyle = f.side === 0 ? '#b91c1c' : '#0284c7';
  ctx.fillRect(-22, -11, 44, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(-10, -11, 20, 4);

  // Sculpted tapered athletic torso (V-taper waist -> broad chest/lats)
  const tg = ctx.createLinearGradient(-shoulderW, -torsoH, shoulderW, 0);
  tg.addColorStop(0, skinDark);
  tg.addColorStop(0.42, skinBase);
  tg.addColorStop(0.76, skinLight);
  tg.addColorStop(1, skinDark);
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.moveTo(-18, -6);
  ctx.quadraticCurveTo(-24, -torsoH * 0.45, -shoulderW - 4, -torsoH + 8);
  ctx.quadraticCurveTo(0, -torsoH - 6, shoulderW + 4, -torsoH + 8);
  ctx.quadraticCurveTo(22, -torsoH * 0.45, 18, -6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 12, 16, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Subtle pectoral & abdominal muscle contour shading
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-14, -torsoH * 0.65);
  ctx.quadraticCurveTo(0, -torsoH * 0.58, 16, -torsoH * 0.65);
  ctx.moveTo(2, -torsoH * 0.6);
  ctx.lineTo(2, -20);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.ellipse(8, -torsoH * 0.72, 10, 5, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Neck
  const neckTop = -torsoH - 12;
  ctx.fillStyle = skinDark;
  drawRoundRect(ctx, -8, neckTop - 2, 18, 18, 5);
  ctx.fill();

  // Realistic head with jawline, nose bridge, ear & hair
  const headX = 3;
  const headY = neckTop - 16;
  const hg = ctx.createRadialGradient(headX + 6, headY - 6, 3, headX, headY, 21);
  hg.addColorStop(0, skinLight);
  hg.addColorStop(0.65, skinBase);
  hg.addColorStop(1, skinDark);
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.ellipse(headX, headY, isTyson ? 17.5 : 16, isTyson ? 19.5 : 20, -0.05, 0, Math.PI * 2);
  ctx.fill();
  // Chin / jaw contour
  ctx.beginPath();
  ctx.moveTo(headX + 5, headY + 14);
  ctx.quadraticCurveTo(headX + 18, headY + 14, headX + 16, headY + 2);
  ctx.lineTo(headX + 10, headY + 10);
  ctx.closePath();
  ctx.fill();
  // Nose bridge
  ctx.fillStyle = skinBase;
  ctx.beginPath();
  ctx.moveTo(headX + 15, headY - 3);
  ctx.lineTo(headX + 20, headY + 4);
  ctx.lineTo(headX + 14, headY + 5);
  ctx.closePath();
  ctx.fill();
  // Ear
  ctx.fillStyle = skinDark;
  ctx.beginPath();
  ctx.ellipse(headX - 10, headY + 1, 3.8, 5.5, 0.1, 0, Math.PI * 2);
  ctx.fill();
  // Hair / fade
  ctx.fillStyle = '#111418';
  ctx.beginPath();
  ctx.ellipse(headX - 2, headY - 8, isTyson ? 15.5 : 15, isTyson ? 11.5 : 12.5, -0.1, Math.PI * 0.92, Math.PI * 2.1);
  ctx.fill();
  // Intense brow & eye
  ctx.fillStyle = '#0c0f14';
  ctx.fillRect(headX + 7, headY - 4, 8, 2.6);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(headX + 9, headY - 1, 4, 2);

  // ========== ARMS & GLOVES ==========
  const leadShX = 11;
  const leadShY = -torsoH + 10;
  const rearShX = -10;
  const rearShY = -torsoH + 12;
  const reach = spec.reach * 0.72;

  let leadElX = 24;
  let leadElY = leadShY + 26;
  let leadHandX = 36;
  let leadHandY = leadShY + 2;

  let rearElX = 6;
  let rearElY = rearShY + 28;
  let rearHandX = 24;
  let rearHandY = headY + 10;

  if (isBlock) {
    leadElX = 20;
    leadElY = headY + 24;
    leadHandX = 26;
    leadHandY = headY - 2;
    rearElX = 12;
    rearElY = headY + 26;
    rearHandX = 18;
    rearHandY = headY + 4;
  } else if (isLight || isDouble1) {
    leadHandX = 36 + reach;
    leadHandY = headY + 4;
    leadElX = (leadShX + leadHandX) * 0.5;
    leadElY = (leadShY + leadHandY) * 0.5 + 4;
  } else if (isDouble2) {
    // Power rear cross on 2nd hit of Double Punch!
    rearHandX = 38 + reach * 1.06;
    rearHandY = headY + 2;
    rearElX = (rearShX + rearHandX) * 0.5;
    rearElY = (rearShY + rearHandY) * 0.5 + 4;
    leadHandX = 24;
    leadHandY = leadShY + 16;
  } else if (isHeavy) {
    leadHandX = 36 + reach * 1.08;
    leadHandY = isTyson ? headY - 6 : headY + 2;
    leadElX = (leadShX + leadHandX) * 0.5 + (isTyson ? 8 : 0);
    leadElY = leadHandY + (isTyson ? 22 : 6);
  } else if (isDive) {
    leadHandX = 38 + reach * 0.88;
    leadHandY = headY + 14;
    leadElX = (leadShX + leadHandX) * 0.5;
    leadElY = leadShY + 10;
    rearHandX = -16;
    rearHandY = rearShY + 18;
    rearElX = -18;
    rearElY = rearShY + 6;
  } else if (isKickActive || isKickStart) {
    leadHandX = 20;
    leadHandY = leadShY + 16;
    rearHandX = -8;
    rearHandY = rearShY + 12;
  } else if (f.action === 'light_startup' || f.action === 'heavy_startup' || f.action === 'double_startup') {
    leadHandX = 18;
    leadHandY = leadShY + 14;
  }

  // Rear arm & glove
  drawLimbSegment(ctx, rearShX, rearShY, rearElX, rearElY, 9.5, 8, skinBase, skinLight, skinDark);
  drawLimbSegment(ctx, rearElX, rearElY, rearHandX, rearHandY, 8, 6.2, skinBase, skinLight, skinDark);
  drawGlove(ctx, rearHandX, rearHandY, Math.atan2(rearHandY - rearElY, rearHandX - rearElX), isDouble2 ? 15.5 : 13, gloveCol, isMma, false);

  // Subtle realistic strike motion arc
  if (isLight || isHeavy || isDouble1 || isDouble2 || isDive) {
    ctx.save();
    ctx.strokeStyle = isHeavy || isDouble2 || isDive ? 'rgba(255, 210, 120, 0.58)' : 'rgba(220, 240, 255, 0.5)';
    ctx.lineWidth = isHeavy || isDouble2 ? 12 : 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (isHeavy && isTyson) {
      ctx.arc(28, leadShY + 24, reach * 0.9, 0.5, -0.82, true);
    } else if (isDouble2) {
      ctx.moveTo(rearShX + 20, rearHandY);
      ctx.lineTo(rearHandX + 6, rearHandY);
    } else {
      ctx.moveTo(leadShX + 20, leadHandY);
      ctx.lineTo(leadHandX + 6, leadHandY);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Lead arm & glove
  drawLimbSegment(ctx, leadShX, leadShY, leadElX, leadElY, 10.5, 8.5, skinBase, skinLight, skinDark);
  drawLimbSegment(ctx, leadElX, leadElY, leadHandX, leadHandY, 8.5, 6.5, skinBase, skinLight, skinDark);
  drawGlove(ctx, leadHandX, leadHandY, Math.atan2(leadHandY - leadElY, leadHandX - leadElX), isHeavy ? 16 : 13.5, gloveCol, isMma, true);

  // Subtle defensive aura (block / parry / counter ready)
  if (isBlock) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(16, headY + 18, 44, -0.9, 0.9);
    ctx.stroke();
  }
  if (f.parryFlash > 0) {
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(24, headY + 10, 50 + (1 - f.parryFlash) * 28, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (f.counterTimer > 0 && !isDown) {
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.52)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, -torsoH * 0.55, 58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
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
  const compact = width < 600;
  const padX = compact ? 10 : Math.max(16, Math.min(48, width * 0.04));
  const timerW = compact ? 64 : 94;
  const gap = compact ? 6 : 10;
  const barW = Math.max(84, Math.min(390, (width - padX * 2 - timerW - gap * 2) / 2));
  const topY = compact ? 56 : 56;
  const centerX = width / 2;

  ctx.save();

  // Round Timer Center Box
  ctx.fillStyle = 'rgba(9, 13, 20, 0.92)';
  ctx.strokeStyle = '#d99b0a';
  ctx.lineWidth = 1.6;
  drawRoundRect(ctx, centerX - timerW / 2, topY - 4, timerW, compact ? 44 : 54, 7);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = `700 ${compact ? 8 : 10}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#fbbf24';
  ctx.fillText(`R${round}/${totalRounds}`, centerX, topY + (compact ? 9 : 11));
  ctx.font = `900 ${compact ? 20 : 27}px "Orbitron", sans-serif`;
  ctx.fillStyle = roundTimer <= 10 ? '#ef4444' : '#ffffff';
  ctx.fillText(`${Math.ceil(Math.max(0, roundTimer))}`, centerX, topY + (compact ? 32 : 41));

  // Fighter 1 (Left)
  const f1X = centerX - timerW / 2 - gap - barW;
  ctx.textAlign = 'left';
  ctx.font = `800 ${compact ? 10 : 13}px "Orbitron", sans-serif`;
  ctx.fillStyle = '#f87171';
  ctx.fillText(f1.name, f1X, topY - 5);
  if (!compact) {
    ctx.textAlign = 'right';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`KD ${'★'.repeat(f1.totalKnockdowns)}`, centerX - timerW / 2 - gap, topY - 5);
  }

  const hpH = compact ? 15 : 21;
  ctx.fillStyle = 'rgba(0,0,0,0.68)';
  drawRoundRect(ctx, f1X, topY + 2, barW, hpH, 4);
  ctx.fill();
  const f1TrailW = Math.max(0, (f1.displayHp / f1.maxHp) * barW);
  ctx.fillStyle = '#f59e0b';
  drawRoundRect(ctx, f1X + (barW - f1TrailW), topY + 2, f1TrailW, hpH, 4);
  ctx.fill();
  const f1W = Math.max(0, (f1.hp / f1.maxHp) * barW);
  ctx.fillStyle = f1.hp > 30 ? '#dc2626' : '#ef4444';
  drawRoundRect(ctx, f1X + (barW - f1W), topY + 2, f1W, hpH, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.2;
  drawRoundRect(ctx, f1X, topY + 2, barW, hpH, 4);
  ctx.stroke();

  const stY = topY + hpH + 5;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  drawRoundRect(ctx, f1X + barW * 0.14, stY, barW * 0.86, compact ? 5 : 7, 3);
  ctx.fill();
  const s1W = Math.max(0, (f1.stamina / 100) * barW * 0.86);
  ctx.fillStyle = f1.action === 'exhausted' ? '#64748b' : '#38bdf8';
  drawRoundRect(ctx, f1X + barW - s1W, stY, s1W, compact ? 5 : 7, 3);
  ctx.fill();

  // Fighter 2 (Right)
  const f2X = centerX + timerW / 2 + gap;
  ctx.textAlign = 'right';
  ctx.font = `800 ${compact ? 10 : 13}px "Orbitron", sans-serif`;
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(f2.name, f2X + barW, topY - 5);
  if (!compact) {
    ctx.textAlign = 'left';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`KD ${'★'.repeat(f2.totalKnockdowns)}`, f2X, topY - 5);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.68)';
  drawRoundRect(ctx, f2X, topY + 2, barW, hpH, 4);
  ctx.fill();
  const f2TrailW = Math.max(0, (f2.displayHp / f2.maxHp) * barW);
  ctx.fillStyle = '#f59e0b';
  drawRoundRect(ctx, f2X, topY + 2, f2TrailW, hpH, 4);
  ctx.fill();
  const f2W = Math.max(0, (f2.hp / f2.maxHp) * barW);
  ctx.fillStyle = f2.hp > 30 ? '#0284c7' : '#ef4444';
  drawRoundRect(ctx, f2X, topY + 2, f2W, hpH, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.2;
  drawRoundRect(ctx, f2X, topY + 2, barW, hpH, 4);
  ctx.stroke();

  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  drawRoundRect(ctx, f2X, stY, barW * 0.86, compact ? 5 : 7, 3);
  ctx.fill();
  const s2W = Math.max(0, (f2.stamina / 100) * barW * 0.86);
  ctx.fillStyle = f2.action === 'exhausted' ? '#64748b' : '#10b981';
  drawRoundRect(ctx, f2X, stY, s2W, compact ? 5 : 7, 3);
  ctx.fill();

  if (refCount > 0) {
    ctx.textAlign = 'center';
    ctx.font = `900 ${compact ? 52 : 72}px "Orbitron", sans-serif`;
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.88)';
    ctx.strokeText(`${refCount}`, centerX, compact ? 190 : 230);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`${refCount}`, centerX, compact ? 190 : 230);
  }

  if (bannerText) {
    ctx.textAlign = 'center';
    ctx.font = `900 ${compact ? 24 : 36}px "Orbitron", sans-serif`;
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(0,0,0,0.92)';
    ctx.strokeText(bannerText, centerX, compact ? 136 : 168);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(bannerText, centerX, compact ? 136 : 168);
  }

  ctx.restore();
}

export function renderUfcFight(r: FightRenderContext): void {
  const { ctx, width, height, arena, f1, f2, camera, particles, callouts, round, totalRounds, roundTimer, refCount, bannerText, timeSec } = r;

  ctx.fillStyle = '#06080d';
  ctx.fillRect(0, 0, width, height);

  const hasTouch = Boolean(ctx.canvas?.parentElement?.classList.contains('has-touch'));
  const floorY = hasTouch && width < 640 ? 32 : 112;

  // Responsive auto-fit zoom so both fighters & ring always frame cleanly on phone & desktop
  const origZoom = camera.zoom;
  const origY = camera.y;
  const fitZoom = Math.min(origZoom, width / 840, height / 490);
  camera.zoom = Math.max(0.45, fitZoom);
  camera.y = hasTouch ? -24 : 8;
  camera.applyTransform(ctx, width, height);
  camera.zoom = origZoom;
  camera.y = origY;

  drawArenaBackground(ctx, arena, floorY, timeSec);

  const first = f1.action.includes('active') || f1.action.includes('hit') ? f2 : f1;
  const second = first === f1 ? f2 : f1;
  drawFighterSprite(ctx, first, floorY, timeSec, arena.id);
  drawFighterSprite(ctx, second, floorY, timeSec, arena.id);

  particles.render(ctx);
  callouts.render(ctx);
  camera.restoreTransform(ctx);

  drawFightHud(ctx, width, f1, f2, round, totalRounds, roundTimer, refCount, bannerText);
}
