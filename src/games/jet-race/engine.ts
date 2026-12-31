import { Camera2D } from '../../engine/camera';
import { FloatingTextManager, formatRaceTime, ordinalSuffix } from '../../engine/canvasUtils';
import { ParticleSystem } from '../../engine/particles';
import { getSettings } from '../../engine/settings';
import { lerp, lerpAngle, reconcileScalar, SnapshotInterpolator } from '../../net/sync';
import {
  type ControlInput,
  createEmptyInput,
  type GameEvent,
  type HudSnapshot,
  type MatchSummary,
} from '../../types/shared';
import { projectPointToSpline, sampleSplineAtProgress } from '../spline';
import type { GameModeEngine, ModeInitConfig } from '../types';
import { renderJetRace, type KillFeedItem } from './renderer';
import { JetRaceRenderer3D } from './renderer3d';
import { getJetSpec, JET_LIVERIES, JET_ROSTER } from './roster';
import { getJetTrack, type JetTrackDef } from './tracks';

const NUM_GATES = 10;
const LOCK_RANGE = 540;
const LOCK_HALF_ANGLE = 0.46; // ~26 deg
const LOCK_BUILD_TIME = 0.55;

interface JetState {
  id: string;
  name: string;
  selectionId: string;
  colorIndex: number;
  isBot: boolean;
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
  cannonCooldown: number;
  missileCooldown: number;
  slowTimer: number;
  stunTimer: number;
  respawnTimer: number;
  spawnShield: number;
  lockTargetId: string | null;
  lockProgress: number;
  wasLocked: boolean;
  nextGate: number;
  lap: number;
  totalProgress: number;
  finished: boolean;
  finishTime: number;
  position: number;
  kills: number;
  deaths: number;
}

interface ProjectileState {
  id: string;
  kind: 'cannon' | 'missile';
  ownerId: string;
  targetId: string | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  damage: number;
  life: number;
}

interface PickupState {
  id: string;
  kind: 'ammo' | 'boost' | 'repair';
  x: number;
  y: number;
  active: boolean;
  respawnTimer: number;
}

interface JetSnapshot {
  countdownTimer: number;
  raceTime: number;
  lapsTotal: number;
  result: MatchSummary | null;
  jets: JetState[];
  projectiles: ProjectileState[];
  pickups: PickupState[];
  killFeed: KillFeedItem[];
}

function normAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class JetRaceEngine implements GameModeEngine {
  private track: JetTrackDef = getJetTrack('archipelago');
  private gateIndices: number[] = [];
  private jets: JetState[] = [];
  private projectiles: ProjectileState[] = [];
  private pickups: PickupState[] = [];
  private killFeed: KillFeedItem[] = [];
  private inputs = new Map<string, ControlInput>();
  private particles = new ParticleSystem();
  private callouts = new FloatingTextManager();
  private camera = new Camera2D();
  private interpolator = new SnapshotInterpolator<JetSnapshot>();
  private pendingEvents: GameEvent[] = [];

  private isHost = true;
  private localPlayerId = '';
  private lapsTotal = 3;
  private countdownTimer = 3.3;
  private lastCountdownInt = 4;
  private raceTime = 0;
  private result: MatchSummary | null = null;
  private finishHoldTimer = 0;
  private lightningFlash = 0;
  private nextLightning = 5.5;
  private projCounter = 0;
  private renderer3d: JetRaceRenderer3D | null = null;
  private lastRenderTimeMs = 0;

  public attachCanvas3D(canvas: HTMLCanvasElement | null): void {
    this.renderer3d?.dispose();
    this.renderer3d = null;
    if (canvas) {
      this.renderer3d = JetRaceRenderer3D.tryCreate(canvas, this.track, this.gateIndices);
    }
  }

  public dispose(): void {
    this.renderer3d?.dispose();
    this.renderer3d = null;
  }

  public init(config: ModeInitConfig): void {
    this.track = getJetTrack(config.trackId);
    this.lastRenderTimeMs = 0;
    this.isHost = config.isHost;
    this.localPlayerId = config.localPlayerId;
    this.lapsTotal = Math.max(1, Math.min(5, config.settings.laps || 3));
    this.countdownTimer = 3.3;
    this.lastCountdownInt = 4;
    this.raceTime = 0;
    this.result = null;
    this.finishHoldTimer = 0;
    this.lightningFlash = 0;
    this.nextLightning = 4.5;
    this.projCounter = 0;
    this.projectiles = [];
    this.killFeed = [];
    this.particles.clear();
    this.callouts.clear();
    this.pendingEvents = [];
    this.interpolator.clear();
    this.inputs.clear();
    this.jets = [];

    this.gateIndices = [];
    for (let i = 0; i < NUM_GATES; i++) {
      this.gateIndices.push(Math.floor((i / NUM_GATES) * this.track.spline.points.length));
    }

    // Spawn floating aerial pickups along the track
    this.pickups = [];
    const pickupKinds: PickupState['kind'][] = ['ammo', 'boost', 'repair'];
    for (let i = 0; i < 9; i++) {
      const sample = sampleSplineAtProgress(this.track.spline, (i + 0.5) / 9);
      const side = i % 2 === 0 ? -52 : 52;
      this.pickups.push({
        id: `pk-${i}`,
        kind: pickupKinds[i % pickupKinds.length],
        x: sample.point.x + sample.normal.x * side,
        y: sample.point.y + sample.normal.y * side,
        active: true,
        respawnTimer: 0,
      });
    }

    const entrants = [...config.participants];
    if (config.settings.fillWithBots) {
      const botNames = ['VIPER AI', 'MAVEN BOT', 'ECHO-7', 'SPECTRE'];
      let b = 0;
      while (entrants.length < 4) {
        entrants.push({
          id: `bot-${b}`,
          name: botNames[b % botNames.length],
          isHost: false,
          isBot: true,
          connected: true,
          ready: true,
          selectionId: JET_ROSTER[(entrants.length + b) % JET_ROSTER.length].id,
          colorIndex: entrants.length,
          pingMs: 0,
          joinedAt: 0,
          role: 'player',
          queuePosition: 0,
        });
        b++;
      }
    }

    const startPt = this.track.spline.points[0];
    const tang = this.track.spline.tangents[0];
    const norm = this.track.spline.normals[0];
    const startAngle = Math.atan2(tang.y, tang.x);

    entrants.forEach((entry, idx) => {
      const spec = getJetSpec(entry.selectionId);
      const row = Math.floor(idx / 2);
      const col = idx % 2 === 0 ? -1 : 1;
      this.jets.push({
        id: entry.id,
        name: entry.name,
        selectionId: entry.selectionId || 'falcon',
        colorIndex: entry.colorIndex ?? idx,
        isBot: Boolean(entry.isBot),
        x: startPt.x - tang.x * (90 + row * 70) + norm.x * col * 42,
        y: startPt.y - tang.y * (90 + row * 70) + norm.y * col * 42,
        angle: startAngle,
        speed: spec.cruiseSpeed * 0.65,
        bank: 0,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        ammo: 3,
        maxAmmo: 4,
        boostMeter: 70,
        boosting: false,
        rolling: false,
        rollTimer: 0,
        rollCooldown: 0,
        cannonCooldown: 0,
        missileCooldown: 0,
        slowTimer: 0,
        stunTimer: 0,
        respawnTimer: 0,
        spawnShield: 0,
        lockTargetId: null,
        lockProgress: 0,
        wasLocked: false,
        nextGate: 1,
        lap: 1,
        totalProgress: -0.02,
        finished: false,
        finishTime: 0,
        position: idx + 1,
        kills: 0,
        deaths: 0,
      });
    });

    const localJet = this.jets.find((j) => j.id === this.localPlayerId) || this.jets[0];
    if (localJet) {
      this.camera.snapTo(localJet.x, localJet.y, 0.85);
    }
  }

  public setInput(playerId: string, input: ControlInput): void {
    this.inputs.set(playerId, { ...input });
  }

  public getCountdownValue(): number {
    if (this.countdownTimer > 0.3) return Math.ceil(this.countdownTimer - 0.3);
    if (this.countdownTimer > -0.55) return 0;
    return -1;
  }

  public handlePlayerDisconnect(playerId: string): void {
    const jet = this.jets.find((j) => j.id === playerId);
    if (jet && !jet.finished) {
      jet.isBot = true;
    }
  }

  private pushFeed(text: string, color: string): void {
    this.killFeed.unshift({ text, color, age: 0 });
    if (this.killFeed.length > 5) this.killFeed.pop();
    this.pendingEvents.push({ type: 'kill_feed', text, color });
  }

  private computeBotInput(jet: JetState): ControlInput {
    const gatePt = this.track.spline.points[this.gateIndices[jet.nextGate % NUM_GATES]];
    let tx = gatePt.x;
    let ty = gatePt.y;

    // Slight detour to grab active nearby pickup
    for (const pk of this.pickups) {
      if (!pk.active) continue;
      if (pk.kind === 'repair' && jet.hp > jet.maxHp * 0.65) continue;
      if (pk.kind === 'ammo' && jet.ammo >= jet.maxAmmo) continue;
      const d = Math.hypot(pk.x - jet.x, pk.y - jet.y);
      if (d < 220) {
        tx = pk.x;
        ty = pk.y;
        break;
      }
    }

    const diff = normAngle(Math.atan2(ty - jet.y, tx - jet.x) - jet.angle);
    const incomingMissile = this.projectiles.some(
      (p) => p.kind === 'missile' && p.targetId === jet.id && Math.hypot(p.x - jet.x, p.y - jet.y) < 220
    );

    return {
      up: true,
      down: false,
      left: diff < -0.07,
      right: diff > 0.07,
      action1: jet.lockTargetId !== null && jet.lockProgress > 0.25,
      action2: jet.lockTargetId !== null && jet.lockProgress >= 0.99 && jet.ammo > 0,
      action3: incomingMissile && jet.rollCooldown <= 0,
      action4: false,
      action5: false,
      action6: false,
      boost: Math.abs(diff) < 0.16 && jet.boostMeter > 45,
    };
  }

  public fireCannon(jet: JetState): void {
    if (jet.cannonCooldown > 0 || jet.respawnTimer > 0) return;
    jet.cannonCooldown = 0.14;
    const speed = jet.speed + 680;
    const sideOffset = (this.projCounter % 2 === 0 ? -1 : 1) * 10;
    const px = jet.x + Math.cos(jet.angle) * 26 - Math.sin(jet.angle) * sideOffset;
    const py = jet.y + Math.sin(jet.angle) * 26 + Math.cos(jet.angle) * sideOffset;
    this.projectiles.push({
      id: `pr-${++this.projCounter}`,
      kind: 'cannon',
      ownerId: jet.id,
      targetId: null,
      x: px,
      y: py,
      vx: Math.cos(jet.angle) * speed,
      vy: Math.sin(jet.angle) * speed,
      angle: jet.angle,
      damage: 10,
      life: 1.05,
    });
    this.pendingEvents.push({ type: 'sfx', sfx: 'cannon', targetId: jet.id });
  }

  public fireMissile(jet: JetState): boolean {
    if (jet.ammo <= 0 || jet.missileCooldown > 0 || jet.respawnTimer > 0) return false;
    const spec = getJetSpec(jet.selectionId);
    jet.ammo--;
    jet.missileCooldown = 0.65;
    const speed = jet.speed + 480;
    const targetId = jet.lockProgress >= 0.95 ? jet.lockTargetId : null;
    this.projectiles.push({
      id: `pr-${++this.projCounter}`,
      kind: 'missile',
      ownerId: jet.id,
      targetId,
      x: jet.x + Math.cos(jet.angle) * 30,
      y: jet.y + Math.sin(jet.angle) * 30,
      vx: Math.cos(jet.angle) * speed,
      vy: Math.sin(jet.angle) * speed,
      angle: jet.angle,
      damage: spec.missileDamage,
      life: 2.8,
    });
    this.pendingEvents.push({ type: 'sfx', sfx: 'missile', targetId: jet.id });
    return true;
  }

  public triggerBarrelRoll(jet: JetState): boolean {
    if (jet.rollCooldown > 0 || jet.rolling || jet.respawnTimer > 0) return false;
    const spec = getJetSpec(jet.selectionId);
    jet.rolling = true;
    jet.rollTimer = 0.65;
    jet.rollCooldown = spec.rollCooldown;
    // Breaks incoming enemy missile locks
    for (const other of this.jets) {
      if (other.lockTargetId === jet.id) {
        other.lockTargetId = null;
        other.lockProgress = 0;
        other.wasLocked = false;
      }
    }
    this.particles.ring(jet.x, jet.y, '#00e5ff', 14, 52, 0.3);
    return true;
  }

  private updateTargetLock(jet: JetState, dt: number): void {
    let bestTarget: JetState | null = null;
    let bestDist = LOCK_RANGE;
    for (const other of this.jets) {
      if (other.id === jet.id || other.respawnTimer > 0 || other.rolling || other.spawnShield > 0) continue;
      const dx = other.x - jet.x;
      const dy = other.y - jet.y;
      const d = Math.hypot(dx, dy);
      if (d > LOCK_RANGE || d < 40) continue;
      const ang = Math.abs(normAngle(Math.atan2(dy, dx) - jet.angle));
      if (ang <= LOCK_HALF_ANGLE && d < bestDist) {
        bestDist = d;
        bestTarget = other;
      }
    }

    if (bestTarget && bestTarget.id === jet.lockTargetId) {
      jet.lockProgress = Math.min(1, jet.lockProgress + dt / LOCK_BUILD_TIME);
      if (jet.lockProgress >= 1 && !jet.wasLocked) {
        jet.wasLocked = true;
        if (jet.id === this.localPlayerId) {
          this.pendingEvents.push({ type: 'sfx', sfx: 'lock', targetId: jet.id });
        }
      }
    } else if (bestTarget) {
      jet.lockTargetId = bestTarget.id;
      jet.lockProgress = Math.min(1, dt / LOCK_BUILD_TIME);
      jet.wasLocked = false;
    } else {
      jet.lockTargetId = null;
      jet.lockProgress = Math.max(0, jet.lockProgress - dt * 2.5);
      jet.wasLocked = false;
    }
  }

  private applyJetPhysics(jet: JetState, input: ControlInput, dt: number): void {
    const spec = getJetSpec(jet.selectionId);

    if (jet.respawnTimer > 0) {
      jet.respawnTimer -= dt;
      if (jet.respawnTimer <= 0) {
        const respawnGate = (jet.nextGate - 1 + NUM_GATES) % NUM_GATES;
        const idx = this.gateIndices[respawnGate];
        jet.x = this.track.spline.points[idx].x;
        jet.y = this.track.spline.points[idx].y;
        jet.angle = Math.atan2(this.track.spline.tangents[idx].y, this.track.spline.tangents[idx].x);
        jet.hp = jet.maxHp;
        jet.ammo = Math.max(jet.ammo, 2);
        jet.stunTimer = 0;
        jet.slowTimer = 0;
        jet.spawnShield = 1.6;
        jet.speed = spec.cruiseSpeed * 0.75;
        this.particles.ring(jet.x, jet.y, '#10f5a0', 12, 70, 0.35);
      }
      return;
    }

    jet.cannonCooldown = Math.max(0, jet.cannonCooldown - dt);
    jet.missileCooldown = Math.max(0, jet.missileCooldown - dt);
    jet.rollCooldown = Math.max(0, jet.rollCooldown - dt);
    jet.slowTimer = Math.max(0, jet.slowTimer - dt);
    jet.stunTimer = Math.max(0, jet.stunTimer - dt);
    jet.spawnShield = Math.max(0, jet.spawnShield - dt);

    if (jet.rolling) {
      jet.rollTimer -= dt;
      if (jet.rollTimer <= 0) {
        jet.rolling = false;
        jet.rollTimer = 0;
      }
    }

    const turn = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    jet.bank += (turn - jet.bank) * Math.min(1, dt * 10);
    const turnPenalty = jet.stunTimer > 0 ? 0.55 : 1;
    const isLocalHuman = jet.id === this.localPlayerId && !jet.isBot;
    const sens = isLocalHuman ? getSettings().steerSensitivity : 1.0;
    jet.angle += turn * sens * spec.turnRate * turnPenalty * dt;

    jet.boosting = input.boost && jet.boostMeter > 2 && jet.stunTimer <= 0;
    if (jet.boosting) {
      jet.boostMeter = Math.max(0, jet.boostMeter - dt * 36);
    } else {
      jet.boostMeter = Math.min(100, jet.boostMeter + dt * 9);
    }

    let targetSpeed = jet.boosting
      ? spec.boostSpeed
      : input.up
      ? spec.cruiseSpeed * 1.08
      : input.down
      ? spec.cruiseSpeed * 0.62
      : spec.cruiseSpeed;

    if (jet.stunTimer > 0) targetSpeed *= 0.45;
    else if (jet.slowTimer > 0) targetSpeed *= 0.78;

    jet.speed += (targetSpeed - jet.speed) * Math.min(1, dt * 4.5);
    jet.x += Math.cos(jet.angle) * jet.speed * dt;
    jet.y += Math.sin(jet.angle) * jet.speed * dt;

    // Damaged smoke trail (< 40% HP)
    if (jet.hp < jet.maxHp * 0.42 && Math.random() < 0.65) {
      this.particles.spawn({
        x: jet.x - Math.cos(jet.angle) * 18,
        y: jet.y - Math.sin(jet.angle) * 18,
        vx: (Math.random() - 0.5) * 28,
        vy: (Math.random() - 0.5) * 28,
        color: Math.random() < 0.25 ? '#ff5d2a' : '#334155',
        size: 8,
        sizeEnd: 22,
        maxLife: 0.65,
        kind: 'smoke',
        alpha: 0.6,
        additive: false,
      });
    }

    if (jet.boosting && Math.random() < 0.7) {
      this.particles.spawn({
        x: jet.x - Math.cos(jet.angle) * 24,
        y: jet.y - Math.sin(jet.angle) * 24,
        color: '#00e5ff',
        size: 5,
        sizeEnd: 14,
        maxLife: 0.25,
        kind: 'ring',
      });
    }

    // Combat actions (host authoritative)
    if (this.isHost && !jet.finished) {
      if (input.action1) this.fireCannon(jet);
      if (input.action2) this.fireMissile(jet);
      if (input.action3) this.triggerBarrelRoll(jet);
      this.updateTargetLock(jet, dt);
    }

    // Gate passage validation
    const gateIdx = this.gateIndices[jet.nextGate % NUM_GATES];
    const gatePt = this.track.spline.points[gateIdx];
    const gateDist = Math.hypot(jet.x - gatePt.x, jet.y - gatePt.y);
    if (gateDist < 125) {
      if (jet.nextGate === 0) {
        if (jet.lap >= this.lapsTotal) {
          if (!jet.finished) {
            jet.finished = true;
            jet.finishTime = this.raceTime;
            this.pushFeed(`${jet.name} FINISHED!`, '#10f5a0');
            this.pendingEvents.push({ type: 'sfx', sfx: 'victory', targetId: jet.id });
          }
        } else {
          jet.lap++;
          this.pendingEvents.push({
            type: 'callout',
            text: jet.lap === this.lapsTotal ? 'FINAL LAP!' : `LAP ${jet.lap}`,
            x: jet.x,
            y: jet.y - 44,
            color: '#ffb703',
            sfx: jet.id === this.localPlayerId ? 'lap' : undefined,
          });
        }
      } else if (jet.id === this.localPlayerId && this.isHost) {
        this.pendingEvents.push({ type: 'sfx', sfx: 'checkpoint', targetId: jet.id });
      }
      jet.nextGate = (jet.nextGate + 1) % NUM_GATES;
    }

    const proj = projectPointToSpline(this.track.spline, jet.x, jet.y);
    const wrapped = jet.nextGate === 1 && proj.progress > 0.75 ? proj.progress - 1 : proj.progress;
    jet.totalProgress = jet.finished ? this.lapsTotal + 2 - jet.finishTime * 0.001 : (jet.lap - 1) + Math.max(-0.2, wrapped);
  }

  private damageJet(attackerId: string, target: JetState, dmg: number, isMissile: boolean): void {
    if (target.respawnTimer > 0) return;
    if (target.rolling || target.spawnShield > 0) {
      this.particles.ring(target.x, target.y, '#00e5ff', 10, 44, 0.25);
      this.pendingEvents.push({
        type: 'callout',
        text: 'DEFLECTED!',
        x: target.x,
        y: target.y - 36,
        color: '#00e5ff',
        sfx: 'parry',
      });
      return;
    }

    target.hp = Math.max(0, target.hp - dmg);
    if (isMissile) {
      target.stunTimer = Math.max(target.stunTimer, 1.4);
      this.pendingEvents.push({
        type: 'callout',
        text: 'EMP STUN!',
        x: target.x,
        y: target.y - 42,
        color: '#ffb703',
        sfx: 'emp',
      });
    } else {
      target.slowTimer = Math.max(target.slowTimer, 0.28);
      this.pendingEvents.push({ type: 'sfx', sfx: 'impact_light' });
    }

    this.particles.burst(target.x, target.y, isMissile ? 18 : 6, '#ffb703', 80, 260, 'spark', 4, 0.35);

    if (target.hp <= 0) {
      const attacker = this.jets.find((j) => j.id === attackerId);
      if (attacker) attacker.kills++;
      target.deaths++;
      target.respawnTimer = 1.45;
      this.particles.burst(target.x, target.y, 26, '#ff5d2a', 60, 320, 'flame', 7, 0.55);
      this.particles.ring(target.x, target.y, '#ffb703', 14, 96, 0.4);
      this.pendingEvents.push({ type: 'sfx', sfx: 'explosion' });
      this.pushFeed(`${attacker ? attacker.name : 'SYSTEM'} SHOT DOWN ${target.name}`, '#ff3b6b');
      if (target.id === this.localPlayerId || attackerId === this.localPlayerId) {
        this.camera.addShake(0.45);
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.kind === 'missile' && pr.targetId) {
        const tgt = this.jets.find((j) => j.id === pr.targetId && j.respawnTimer <= 0 && !j.rolling);
        if (tgt) {
          const desired = Math.atan2(tgt.y - pr.y, tgt.x - pr.x);
          const diff = normAngle(desired - pr.angle);
          pr.angle += Math.max(-4.5 * dt, Math.min(4.5 * dt, diff));
          const spd = Math.hypot(pr.vx, pr.vy);
          pr.vx = Math.cos(pr.angle) * spd;
          pr.vy = Math.sin(pr.angle) * spd;
        }
        if (Math.random() < 0.75) {
          this.particles.spawn({
            x: pr.x,
            y: pr.y,
            color: '#cbd5e1',
            size: 4,
            sizeEnd: 12,
            maxLife: 0.4,
            kind: 'smoke',
            alpha: 0.5,
            additive: false,
          });
        }
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      let hit = false;
      for (const jet of this.jets) {
        if (jet.id === pr.ownerId || jet.respawnTimer > 0) continue;
        const d = Math.hypot(jet.x - pr.x, jet.y - pr.y);
        if (d < (pr.kind === 'missile' ? 32 : 24)) {
          this.damageJet(pr.ownerId, jet, pr.damage, pr.kind === 'missile');
          hit = true;
          break;
        }
      }
      if (hit) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updatePickups(dt: number): void {
    for (const pk of this.pickups) {
      if (!pk.active) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) pk.active = true;
        continue;
      }
      for (const jet of this.jets) {
        if (jet.respawnTimer > 0) continue;
        if (Math.hypot(jet.x - pk.x, jet.y - pk.y) < 38) {
          pk.active = false;
          pk.respawnTimer = 8.0;
          if (pk.kind === 'ammo') {
            jet.ammo = Math.min(jet.maxAmmo, jet.ammo + 2);
            this.callouts.add('+2 MISSILES', pk.x, pk.y - 20, '#ff6b8f', 0.9);
          } else if (pk.kind === 'boost') {
            jet.boostMeter = Math.min(100, jet.boostMeter + 65);
            this.callouts.add('+BOOST', pk.x, pk.y - 20, '#00e5ff', 0.9);
          } else {
            jet.hp = Math.min(jet.maxHp, jet.hp + 40);
            this.callouts.add('+40 HP', pk.x, pk.y - 20, '#10f5a0', 0.9);
          }
          this.pendingEvents.push({ type: 'sfx', sfx: 'pickup', targetId: jet.id });
          break;
        }
      }
    }
  }

  private updateStandings(): void {
    const sorted = [...this.jets].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    sorted.forEach((j, idx) => {
      j.position = idx + 1;
    });
  }

  private buildSummary(): MatchSummary {
    const sorted = [...this.jets].sort((a, b) => a.position - b.position);
    const winner = sorted[0];
    return {
      mode: 'jet-race',
      title: 'SQUADRON FINISH',
      subtitle: `${this.track.name} · ${this.lapsTotal} LAPS`,
      winnerId: winner?.id ?? null,
      winnerName: winner?.name ?? 'UNKNOWN',
      rows: sorted.map((j) => {
        const livery = JET_LIVERIES[j.colorIndex % JET_LIVERIES.length];
        return {
          playerId: j.id,
          name: j.name,
          selectionId: j.selectionId,
          selectionName: getJetSpec(j.selectionId).name,
          rank: j.position,
          isBot: j.isBot,
          primaryStatLabel: 'Time',
          primaryStatValue: j.finished ? formatRaceTime(j.finishTime) : `LAP ${j.lap}/${this.lapsTotal}`,
          secondaryStatLabel: 'K/D',
          secondaryStatValue: `${j.kills} / ${j.deaths}`,
          accentColor: livery[0],
        };
      }),
    };
  }

  public step(dt: number): void {
    this.particles.update(dt);
    this.callouts.update(dt);
    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      this.killFeed[i].age += dt;
      if (this.killFeed[i].age > 5.8) this.killFeed.splice(i, 1);
    }

    if (this.track.ambientLightning) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.lightningFlash = 0.9;
        this.nextLightning = 4 + Math.random() * 6;
      }
    }

    if (this.countdownTimer > -0.6) {
      this.countdownTimer -= dt;
      const cv = this.getCountdownValue();
      if (cv > 0 && cv < this.lastCountdownInt) {
        this.lastCountdownInt = cv;
        this.pendingEvents.push({ type: 'countdown', value: cv });
      } else if (cv === 0 && this.lastCountdownInt !== 0) {
        this.lastCountdownInt = 0;
        this.pendingEvents.push({ type: 'go' });
      }
    }

    const active = this.countdownTimer <= 0.3;
    if (active && !this.result) {
      this.raceTime += dt;
      for (const jet of this.jets) {
        const input = jet.isBot || jet.finished ? this.computeBotInput(jet) : this.inputs.get(jet.id) || createEmptyInput();
        this.applyJetPhysics(jet, input, dt);
      }
      this.updateProjectiles(dt);
      this.updatePickups(dt);
      this.updateStandings();

      const humans = this.jets.filter((j) => !j.isBot);
      const allDone = humans.length > 0 ? humans.every((j) => j.finished) : this.jets.every((j) => j.finished);
      const anyDone = humans.some((j) => j.finished);
      if (allDone) {
        this.finishHoldTimer += dt;
        if (!this.result && this.finishHoldTimer > 0.6) this.result = this.buildSummary();
      } else if (anyDone) {
        this.finishHoldTimer += dt;
        if (!this.result && this.finishHoldTimer > 10) this.result = this.buildSummary();
      }
    }

    // Consume local callouts so host/solo see them directly
    for (const ev of this.pendingEvents) {
      if (ev.type === 'callout' && ev.text && typeof ev.x === 'number' && typeof ev.y === 'number') {
        this.callouts.add(ev.text, ev.x, ev.y, ev.color);
      }
    }

    const localJet = this.jets.find((j) => j.id === this.localPlayerId) || this.jets[0];
    if (localJet) {
      const lookX = localJet.x + Math.cos(localJet.angle) * 90;
      const lookY = localJet.y + Math.sin(localJet.angle) * 90;
      this.camera.follow(lookX, lookY, localJet.boosting ? 0.78 : 0.85, dt, 6.8);
    }
    this.camera.update(dt);
  }

  public predictLocal(localPlayerId: string, input: ControlInput, dt: number): void {
    const localJet = this.jets.find((j) => j.id === localPlayerId);
    if (!localJet || this.countdownTimer > 0.3 || this.result) return;
    this.applyJetPhysics(localJet, input, dt);
    this.camera.follow(
      localJet.x + Math.cos(localJet.angle) * 85,
      localJet.y + Math.sin(localJet.angle) * 85,
      localJet.boosting ? 0.78 : 0.85,
      dt,
      6.8
    );
    this.camera.update(dt);
    this.particles.update(dt);
    this.callouts.update(dt);
  }

  public getSnapshot(): JetSnapshot {
    return {
      countdownTimer: this.countdownTimer,
      raceTime: this.raceTime,
      lapsTotal: this.lapsTotal,
      result: this.result,
      jets: this.jets.map((j) => ({ ...j })),
      projectiles: this.projectiles.map((p) => ({ ...p })),
      pickups: this.pickups.map((p) => ({ ...p })),
      killFeed: this.killFeed.map((k) => ({ ...k })),
    };
  }

  public drainEvents(): GameEvent[] {
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  public applySnapshot(snapshot: unknown, events: GameEvent[], localPlayerId: string): void {
    const snap = snapshot as JetSnapshot;
    if (!snap || !Array.isArray(snap.jets)) return;
    this.interpolator.push(Math.round(snap.raceTime * 60), snap);
    this.countdownTimer = snap.countdownTimer;
    this.raceTime = snap.raceTime;
    this.lapsTotal = snap.lapsTotal;
    if (snap.result) this.result = snap.result;
    this.projectiles = snap.projectiles;
    this.pickups = snap.pickups;
    this.killFeed = snap.killFeed;

    const bracket = this.interpolator.getBracket();
    for (const sj of snap.jets) {
      let jet = this.jets.find((j) => j.id === sj.id);
      if (!jet) {
        jet = { ...sj };
        this.jets.push(jet);
      }
      if (sj.id === localPlayerId) {
        jet.x = reconcileScalar(jet.x, sj.x, 0.36);
        jet.y = reconcileScalar(jet.y, sj.y, 0.36);
        jet.angle = lerpAngle(jet.angle, sj.angle, 0.45);
      } else if (bracket) {
        const older = bracket.older.jets.find((j) => j.id === sj.id) || sj;
        const newer = bracket.newer.jets.find((j) => j.id === sj.id) || sj;
        jet.x = lerp(older.x, newer.x, bracket.alpha);
        jet.y = lerp(older.y, newer.y, bracket.alpha);
        jet.angle = lerpAngle(older.angle, newer.angle, bracket.alpha);
      } else {
        jet.x = sj.x;
        jet.y = sj.y;
        jet.angle = sj.angle;
      }
      jet.speed = sj.speed;
      jet.bank = sj.bank;
      jet.hp = sj.hp;
      jet.maxHp = sj.maxHp;
      jet.ammo = sj.ammo;
      jet.boostMeter = sj.boostMeter;
      jet.boosting = sj.boosting;
      jet.rolling = sj.rolling;
      jet.rollTimer = sj.rollTimer;
      jet.rollCooldown = sj.rollCooldown;
      jet.stunTimer = sj.stunTimer;
      jet.respawnTimer = sj.respawnTimer;
      jet.spawnShield = sj.spawnShield;
      jet.lockTargetId = sj.lockTargetId;
      jet.lockProgress = sj.lockProgress;
      jet.nextGate = sj.nextGate;
      jet.lap = sj.lap;
      jet.position = sj.position;
      jet.kills = sj.kills;
      jet.deaths = sj.deaths;
      jet.finished = sj.finished;
      jet.finishTime = sj.finishTime;
      jet.isBot = sj.isBot;
    }

    for (const ev of events) {
      if (ev.type === 'callout' && ev.text && typeof ev.x === 'number' && typeof ev.y === 'number') {
        this.callouts.add(ev.text, ev.x, ev.y, ev.color);
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    localPlayerId: string,
    hudStateOut: HudSnapshot
  ): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
    const dt = this.lastRenderTimeMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastRenderTimeMs) / 1000)) : 1 / 60;
    this.lastRenderTimeMs = nowMs;

    if (this.renderer3d) {
      const shakeOff = this.camera.getShakeOffset();
      const shakeMag = Math.min(1, Math.hypot(shakeOff.x, shakeOff.y) / 14);
      this.renderer3d.render({
        ctx2d: ctx,
        width,
        height,
        track: this.track,
        jets: this.jets,
        projectiles: this.projectiles,
        pickups: this.pickups,
        localJetId: localPlayerId,
        lapsTotal: this.lapsTotal,
        raceTime: this.raceTime,
        lightningFlash: this.lightningFlash,
        gateIndices: this.gateIndices,
        killFeed: this.killFeed,
        callouts: this.callouts,
        shakeAmount: shakeMag,
        dt,
      });
    } else {
      renderJetRace({
        ctx,
        width,
        height,
        track: this.track,
        jets: this.jets,
        projectiles: this.projectiles,
        pickups: this.pickups,
        localJetId: localPlayerId,
        camera: this.camera,
        particles: this.particles,
        callouts: this.callouts,
        killFeed: this.killFeed,
        lapsTotal: this.lapsTotal,
        raceTime: this.raceTime,
        lightningFlash: this.lightningFlash,
        gateIndices: this.gateIndices,
      });
    }

    const localJet = this.jets.find((j) => j.id === localPlayerId) || this.jets[0];
    hudStateOut.mode = 'jet-race';
    hudStateOut.phaseLabel = this.track.name;
    hudStateOut.primaryMetric = localJet ? `${ordinalSuffix(localJet.position)} / ${this.jets.length}` : '—';
    hudStateOut.secondaryMetric = localJet ? `HP ${Math.round(localJet.hp)} · MSL ${localJet.ammo}` : '';
    hudStateOut.timerText = formatRaceTime(this.raceTime);
    hudStateOut.speedRatio = localJet ? localJet.speed / 620 : 0;
    hudStateOut.isEngineActive = this.countdownTimer <= 0.3 && !this.result && (localJet?.respawnTimer ?? 0) <= 0;
    hudStateOut.isJet = true;
    hudStateOut.killFeed = this.killFeed;
    hudStateOut.countdown = this.getCountdownValue();
  }

  public getMatchResult(): MatchSummary | null {
    return this.result;
  }

  // Test helpers
  public getJetsForTest(): JetState[] {
    return this.jets;
  }

  public getProjectilesForTest(): ProjectileState[] {
    return this.projectiles;
  }

  public getPickupsForTest(): PickupState[] {
    return this.pickups;
  }

  public getKillFeedForTest(): KillFeedItem[] {
    return this.killFeed;
  }

  public skipCountdownForTest(): void {
    this.countdownTimer = -1;
    this.lastCountdownInt = 0;
  }
}
