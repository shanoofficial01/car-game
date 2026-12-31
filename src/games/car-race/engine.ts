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
import { renderCarRace, type SkidMark } from './renderer';
import { CarRaceRenderer3D } from './renderer3d';
import { CAR_LIVERIES, CAR_ROSTER, getCarSpec } from './roster';
import { getCarTrack, type CarTrackDef } from './tracks';

const NUM_CHECKPOINTS = 10;
const CAR_RADIUS = 20;

interface CarState {
  id: string;
  name: string;
  selectionId: string;
  colorIndex: number;
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  steerVisual: number;
  drifting: boolean;
  boosting: boolean;
  boostMeter: number;
  slipstream: number;
  lap: number;
  nextCheckpoint: number;
  progress: number;
  totalProgress: number;
  finished: boolean;
  finishTime: number;
  bestLap: number;
  lapStartTime: number;
  position: number;
  driftHoldTime: number;
  aiLaneOffset: number;
}

interface CarSnapshot {
  countdownTimer: number;
  raceTime: number;
  lapsTotal: number;
  finishedAll: boolean;
  result: MatchSummary | null;
  cars: Array<{
    id: string;
    name: string;
    selectionId: string;
    colorIndex: number;
    isBot: boolean;
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    speed: number;
    steerVisual: number;
    drifting: boolean;
    boosting: boolean;
    boostMeter: number;
    slipstream: number;
    lap: number;
    nextCheckpoint: number;
    totalProgress: number;
    finished: boolean;
    finishTime: number;
    bestLap: number;
    position: number;
  }>;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class CarRaceEngine implements GameModeEngine {
  private track: CarTrackDef = getCarTrack('coastal');
  private cars: CarState[] = [];
  private inputs = new Map<string, ControlInput>();
  private skids: SkidMark[] = [];
  private particles = new ParticleSystem();
  private callouts = new FloatingTextManager();
  private camera = new Camera2D();
  private interpolator = new SnapshotInterpolator<CarSnapshot>();
  private pendingEvents: GameEvent[] = [];

  private isHost = true;
  private localPlayerId = '';
  private lapsTotal = 3;
  private countdownTimer = 3.6;
  private lastCountdownInt = 4;
  private raceTime = 0;
  private result: MatchSummary | null = null;
  private finishHoldTimer = 0;
  private renderer3d: CarRaceRenderer3D | null = null;
  private shockwaveMap = new Map<string, boolean>();
  private lastRenderTimeMs = 0;

  public attachCanvas3D(canvas: HTMLCanvasElement | null): void {
    this.renderer3d?.dispose();
    this.renderer3d = null;
    if (canvas) {
      this.renderer3d = CarRaceRenderer3D.tryCreate(canvas, this.track);
    }
  }

  public dispose(): void {
    this.renderer3d?.dispose();
    this.renderer3d = null;
    this.shockwaveMap.clear();
  }

  public init(config: ModeInitConfig): void {
    this.track = getCarTrack(config.trackId);
    this.shockwaveMap.clear();
    this.lastRenderTimeMs = 0;
    this.isHost = config.isHost;
    this.localPlayerId = config.localPlayerId;
    this.lapsTotal = Math.max(1, Math.min(5, config.settings.laps || 3));
    this.countdownTimer = 3.3;
    this.lastCountdownInt = 4;
    this.raceTime = 0;
    this.result = null;
    this.finishHoldTimer = 0;
    this.skids = [];
    this.particles.clear();
    this.callouts.clear();
    this.pendingEvents = [];
    this.interpolator.clear();
    this.inputs.clear();
    this.cars = [];

    const entrants = [...config.participants];
    if (config.settings.fillWithBots) {
      const botNames = ['APEX BOT', 'DRIFT KING', 'TURBO AI', 'TOUGE PRO'];
      let botIdx = 0;
      while (entrants.length < 4) {
        const carPick = CAR_ROSTER[(entrants.length + botIdx) % CAR_ROSTER.length].id;
        entrants.push({
          id: `bot-${botIdx}`,
          name: botNames[botIdx % botNames.length],
          isHost: false,
          isBot: true,
          connected: true,
          ready: true,
          selectionId: carPick,
          colorIndex: entrants.length,
          pingMs: 0,
          joinedAt: 0,
          role: 'player',
          queuePosition: 0,
        });
        botIdx++;
      }
    }

    const startTangent = this.track.spline.tangents[0];
    const startNormal = this.track.spline.normals[0];
    const startAngle = Math.atan2(startTangent.y, startTangent.x);
    const startPt = this.track.spline.points[0];

    entrants.forEach((entry, idx) => {
      const row = Math.floor(idx / 2);
      const col = idx % 2 === 0 ? -1 : 1;
      const backDist = 54 + row * 68;
      const latDist = col * 34;
      const x = startPt.x - startTangent.x * backDist + startNormal.x * latDist;
      const y = startPt.y - startTangent.y * backDist + startNormal.y * latDist;

      this.cars.push({
        id: entry.id,
        name: entry.name,
        selectionId: entry.selectionId || 'supra',
        colorIndex: entry.colorIndex ?? idx,
        isBot: Boolean(entry.isBot),
        x,
        y,
        vx: 0,
        vy: 0,
        angle: startAngle,
        speed: 0,
        steerVisual: 0,
        drifting: false,
        boosting: false,
        boostMeter: 45,
        slipstream: 0,
        lap: 1,
        nextCheckpoint: 1,
        progress: 0,
        totalProgress: -0.02 - row * 0.01,
        finished: false,
        finishTime: 0,
        bestLap: Infinity,
        lapStartTime: 0,
        position: idx + 1,
        driftHoldTime: 0,
        aiLaneOffset: col * 24,
      });
    });

    const localCar = this.cars.find((c) => c.id === this.localPlayerId) || this.cars[0];
    if (localCar) {
      this.camera.snapTo(localCar.x, localCar.y, 0.92);
    }
  }

  public setInput(playerId: string, input: ControlInput): void {
    this.inputs.set(playerId, { ...input });
  }

  public getCountdownValue(): number {
    if (this.countdownTimer > 0.3) return Math.ceil(this.countdownTimer - 0.3);
    if (this.countdownTimer > -0.55) return 0; // GO!
    return -1;
  }

  public handlePlayerDisconnect(playerId: string): void {
    const car = this.cars.find((c) => c.id === playerId);
    if (car && !car.finished) {
      car.isBot = true;
    }
  }

  private computeBotInput(car: CarState): ControlInput {
    const proj = projectPointToSpline(this.track.spline, car.x, car.y);
    const lookAheadProgress = (proj.progress + 0.055) % 1;
    const targetSample = sampleSplineAtProgress(this.track.spline, lookAheadProgress);
    const tx = targetSample.point.x + targetSample.normal.x * car.aiLaneOffset;
    const ty = targetSample.point.y + targetSample.normal.y * car.aiLaneOffset;

    const desiredAngle = Math.atan2(ty - car.y, tx - car.x);
    const diff = normalizeAngle(desiredAngle - car.angle);

    // Check sharpness of turn ahead
    const farSample = sampleSplineAtProgress(this.track.spline, (proj.progress + 0.11) % 1);
    const farTurn = Math.abs(
      normalizeAngle(
        Math.atan2(farSample.tangent.y, farSample.tangent.x) -
          Math.atan2(targetSample.tangent.y, targetSample.tangent.x)
      )
    );

    const isStraight = Math.abs(diff) < 0.14 && farTurn < 0.25;
    return {
      up: true,
      down: farTurn > 0.65 && car.speed > 360,
      left: diff < -0.06,
      right: diff > 0.06,
      action1: false,
      action2: Math.abs(diff) > 0.42 && car.speed > 260,
      action3: false,
      action4: false,
      action5: false,
      action6: false,
      boost: isStraight && car.boostMeter >= 55,
    };
  }

  private applyCarPhysics(car: CarState, input: ControlInput, dt: number): void {
    const spec = getCarSpec(car.selectionId);
    const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    car.steerVisual += (steer - car.steerVisual) * Math.min(1, dt * 12);

    const forwardX = Math.cos(car.angle);
    const forwardY = Math.sin(car.angle);
    const rightX = -forwardY;
    const rightY = forwardX;

    let fwdVel = car.vx * forwardX + car.vy * forwardY;
    let latVel = car.vx * rightX + car.vy * rightY;

    // Surface detection
    const proj = projectPointToSpline(this.track.spline, car.x, car.y);
    const onRoad = Math.abs(proj.lateralOffset) <= this.track.roadHalfWidth + 6;
    const maxSpeedMult = onRoad ? 1.0 : spec.offRoadRetention;

    // Slipstream detection
    let slipTarget = 0;
    for (const other of this.cars) {
      if (other.id === car.id) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 45 && dist < 240) {
        const aheadAngle = Math.abs(normalizeAngle(Math.atan2(dy, dx) - car.angle));
        if (aheadAngle < 0.32 && other.speed > 140) {
          slipTarget = Math.max(slipTarget, 1 - (dist - 45) / 195);
        }
      }
    }
    car.slipstream += (slipTarget - car.slipstream) * Math.min(1, dt * 4);

    // Drift & Nitro (with Asphalt Shockwave Nitro when activated >= 80% meter)
    const settings = getSettings();
    const isLocalHuman = car.id === this.localPlayerId && !car.isBot;
    const accelPressed = input.up || (isLocalHuman && settings.autoAccelerate && !input.down && !input.action3);

    const wantsDrift = input.action2 || (Math.abs(steer) > 0 && Math.abs(latVel) > 65);
    car.drifting = wantsDrift && fwdVel > 155;
    const wantsBoost = (input.boost || input.action1) && car.boostMeter > 2;
    const wasBoosting = car.boosting;
    car.boosting = wantsBoost && !car.finished && (accelPressed || fwdVel > 100);

    if (car.boosting && !wasBoosting) {
      const triggeredShockwave = car.boostMeter >= 80;
      this.shockwaveMap.set(car.id, triggeredShockwave);
      if (this.isHost) {
        this.pendingEvents.push({ type: 'sfx', sfx: 'nitro', targetId: car.id });
        if (triggeredShockwave && !car.isBot) {
          this.pendingEvents.push({
            type: 'callout',
            text: 'SHOCKWAVE!',
            x: car.x,
            y: car.y - 44,
            color: '#e879f9',
          });
        }
      }
    } else if (!car.boosting) {
      this.shockwaveMap.set(car.id, false);
    }

    const isShockwave = Boolean(this.shockwaveMap.get(car.id));
    if (car.boosting) {
      car.boostMeter = Math.max(0, car.boostMeter - dt * (isShockwave ? 38 : 34));
    }

    const boostMult = car.boosting ? spec.nitroMultiplier * (isShockwave ? 1.12 : 1.0) : 1.0;
    const slipMult = 1 + car.slipstream * 0.12;
    const topSpeed = spec.maxSpeed * maxSpeedMult * boostMult * slipMult;

    if (accelPressed) {
      fwdVel += spec.accel * boostMult * dt;
    } else if (input.down || input.action3) {
      if (fwdVel > 20) fwdVel -= 620 * dt;
      else fwdVel -= 260 * dt;
    } else {
      // Natural rolling drag
      fwdVel *= Math.pow(0.975, dt * 60);
    }

    if (!onRoad) {
      fwdVel *= Math.pow(this.track.offRoadDrag, dt * 60);
    }

    fwdVel = Math.max(-180, Math.min(topSpeed, fwdVel));

    // Steering angular velocity (scaled by user steerSensitivity for local player)
    const speedFactor = Math.min(1, Math.abs(fwdVel) / 180);
    const reverseSign = fwdVel >= -5 ? 1 : -1;
    const driftTurnBonus = car.drifting ? 1.24 : 1.0;
    const sens = isLocalHuman ? settings.steerSensitivity : 1.0;
    car.angle += steer * sens * spec.turnRate * speedFactor * driftTurnBonus * reverseSign * dt;

    // Lateral grip damping (lower when drifting -> juicy sideways slide)
    const activeGrip = (car.drifting ? spec.driftGrip : spec.grip) * this.track.gripMultiplier;
    latVel *= Math.exp(-activeGrip * dt);

    // Drift boost charge
    if (car.drifting) {
      car.driftHoldTime += dt;
      const charge = (18 + Math.min(20, Math.abs(latVel) * 0.08)) * spec.driftChargeRate * (onRoad ? 1 : 0.55);
      car.boostMeter = Math.min(100, car.boostMeter + charge * dt);
      if (Math.random() < 0.45) {
        const rearX = car.x - Math.cos(car.angle) * 18;
        const rearY = car.y - Math.sin(car.angle) * 18;
        this.particles.spawn({
          x: rearX + (Math.random() - 0.5) * 12,
          y: rearY + (Math.random() - 0.5) * 12,
          vx: -Math.cos(car.angle) * 40 + (Math.random() - 0.5) * 30,
          vy: -Math.sin(car.angle) * 40 + (Math.random() - 0.5) * 30,
          color: car.driftHoldTime > 1.1 ? '#ffb703' : '#e2e8f0',
          size: car.driftHoldTime > 1.1 ? 5 : 6.5,
          sizeEnd: car.driftHoldTime > 1.1 ? 1 : 16,
          maxLife: car.driftHoldTime > 1.1 ? 0.25 : 0.42,
          kind: car.driftHoldTime > 1.1 ? 'spark' : 'smoke',
          alpha: 0.65,
        });
      }
    } else {
      if (car.driftHoldTime > 1.1 && this.isHost && !car.isBot) {
        this.pendingEvents.push({
          type: 'callout',
          text: 'DRIFT +BOOST!',
          x: car.x,
          y: car.y - 40,
          color: '#00e5ff',
        });
      }
      car.driftHoldTime = 0;
    }

    if (car.boosting && Math.random() < 0.7) {
      const rearX = car.x - Math.cos(car.angle) * 24;
      const rearY = car.y - Math.sin(car.angle) * 24;
      this.particles.spawn({
        x: rearX + (Math.random() - 0.5) * 8,
        y: rearY + (Math.random() - 0.5) * 8,
        vx: -Math.cos(car.angle) * 140,
        vy: -Math.sin(car.angle) * 140,
        color: Math.random() < 0.5 ? '#00e5ff' : '#ffb703',
        size: 6,
        sizeEnd: 0,
        maxLife: 0.22,
        kind: 'flame',
      });
    }

    const newFwdX = Math.cos(car.angle);
    const newFwdY = Math.sin(car.angle);
    const newRightX = -newFwdY;
    const newRightY = newFwdX;

    car.vx = newFwdX * fwdVel + newRightX * latVel;
    car.vy = newFwdY * fwdVel + newRightY * latVel;
    car.speed = fwdVel;

    const prevX = car.x;
    const prevY = car.y;
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // Skidmarks on drifting
    if (car.drifting || Math.abs(latVel) > 120) {
      const rx = prevX - newFwdX * 15;
      const ry = prevY - newFwdY * 15;
      const rx2 = car.x - newFwdX * 15;
      const ry2 = car.y - newFwdY * 15;
      for (const side of [-9, 9]) {
        this.skids.push({
          x1: rx + newRightX * side,
          y1: ry + newRightY * side,
          x2: rx2 + newRightX * side,
          y2: ry2 + newRightY * side,
          alpha: 0.42,
        });
      }
      if (this.skids.length > 420) {
        this.skids.splice(0, this.skids.length - 420);
      }
    }

    // Soft outer guard barrier aligned with visual 3D Armco wall
    const postProj = projectPointToSpline(this.track.spline, car.x, car.y);
    const barrierDist = this.track.roadHalfWidth + 24;
    if (Math.abs(postProj.lateralOffset) > barrierDist) {
      const sign = Math.sign(postProj.lateralOffset);
      car.x = postProj.closest.x + postProj.normal.x * sign * barrierDist;
      car.y = postProj.closest.y + postProj.normal.y * sign * barrierDist;
      car.vx *= 0.82;
      car.vy *= 0.82;
      car.speed *= 0.82;
      if (this.isHost) {
        this.particles.burst(car.x, car.y, 4, '#ffb703', 60, 140, 'spark', 3, 0.2);
      }
    }

    // Checkpoint validation (prevents reverse-lap cheating)
    const cpIndex = Math.floor(postProj.progress * NUM_CHECKPOINTS) % NUM_CHECKPOINTS;
    if (cpIndex === car.nextCheckpoint || cpIndex === (car.nextCheckpoint + 1) % NUM_CHECKPOINTS) {
      if (car.nextCheckpoint === 0 && (cpIndex === 0 || cpIndex === 1)) {
        // Valid lap crossing!
        const lapDuration = this.raceTime - car.lapStartTime;
        if (car.lapStartTime > 0 && lapDuration > 4) {
          car.bestLap = Math.min(car.bestLap, lapDuration);
        } else if (car.lap === 1 && lapDuration > 4) {
          car.bestLap = Math.min(car.bestLap, lapDuration);
        }
        car.lapStartTime = this.raceTime;
        if (car.lap >= this.lapsTotal) {
          if (!car.finished) {
            car.finished = true;
            car.finishTime = this.raceTime;
            this.pendingEvents.push({
              type: 'finish',
              targetId: car.id,
              sfx: 'victory',
              text: `${car.name} FINISHED!`,
              x: car.x,
              y: car.y - 45,
              color: '#10f5a0',
            });
          }
        } else {
          car.lap++;
          this.pendingEvents.push({
            type: 'callout',
            targetId: car.id,
            sfx: car.id === this.localPlayerId ? 'lap' : undefined,
            text: car.lap === this.lapsTotal ? 'FINAL LAP!' : `LAP ${car.lap}`,
            x: car.x,
            y: car.y - 46,
            color: '#ffb703',
          });
        }
      }
      car.nextCheckpoint = (cpIndex + 1) % NUM_CHECKPOINTS;
    }

    // Monotonic progress calculation for standings
    const validProg =
      car.nextCheckpoint === 1 && postProj.progress > 0.75 ? postProj.progress - 1 : postProj.progress;
    car.progress = postProj.progress;
    car.totalProgress = car.finished
      ? this.lapsTotal + 2 - car.finishTime * 0.001
      : (car.lap - 1) + Math.max(-0.2, validProg);
  }

  private resolveCarCollisions(): void {
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const a = this.cars[i];
        const b = this.cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = CAR_RADIUS * 1.95;
        if (dist > 0.001 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const impulse = -0.62 * velAlongNormal;
            a.vx -= impulse * nx;
            a.vy -= impulse * ny;
            b.vx += impulse * nx;
            b.vy += impulse * ny;

            if (Math.abs(velAlongNormal) > 65) {
              const mx = (a.x + b.x) * 0.5;
              const my = (a.y + b.y) * 0.5;
              this.particles.burst(mx, my, 8, '#ffb703', 70, 210, 'spark', 3.5, 0.28);
              this.pendingEvents.push({ type: 'sfx', sfx: 'impact_light' });
              if (a.id === this.localPlayerId || b.id === this.localPlayerId) {
                this.camera.addShake(0.24);
              }
            }
          }
        }
      }
    }
  }

  private updateStandings(): void {
    const sorted = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    sorted.forEach((c, idx) => {
      c.position = idx + 1;
    });
  }

  private buildSummary(): MatchSummary {
    const sorted = [...this.cars].sort((a, b) => a.position - b.position);
    const winner = sorted[0];
    return {
      mode: 'car-race',
      title: 'CHECKERED FLAG',
      subtitle: `${this.track.name} · ${this.lapsTotal} LAPS`,
      winnerId: winner?.id ?? null,
      winnerName: winner?.name ?? 'UNKNOWN',
      rows: sorted.map((c) => {
        const spec = getCarSpec(c.selectionId);
        const livery = CAR_LIVERIES[c.colorIndex % CAR_LIVERIES.length];
        return {
          playerId: c.id,
          name: c.name,
          selectionId: c.selectionId,
          selectionName: spec.name,
          rank: c.position,
          isBot: c.isBot,
          primaryStatLabel: 'Time',
          primaryStatValue: c.finished ? formatRaceTime(c.finishTime) : `LAP ${c.lap}/${this.lapsTotal}`,
          secondaryStatLabel: 'Best Lap',
          secondaryStatValue: Number.isFinite(c.bestLap) ? formatRaceTime(c.bestLap) : '—',
          accentColor: livery[0],
        };
      }),
    };
  }

  public step(dt: number): void {
    this.particles.update(dt);
    this.callouts.update(dt);
    for (let i = this.skids.length - 1; i >= 0; i--) {
      this.skids[i].alpha -= dt * 0.045;
      if (this.skids[i].alpha <= 0.02) this.skids.splice(i, 1);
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

    const canMove = this.countdownTimer <= 0.3;
    if (canMove && !this.result) {
      this.raceTime += dt;
    }

    if (canMove) {
      for (const car of this.cars) {
        const input = car.isBot || car.finished ? this.computeBotInput(car) : this.inputs.get(car.id) || createEmptyInput();
        this.applyCarPhysics(car, input, dt);
      }
      this.resolveCarCollisions();
      this.updateStandings();

      // Finish check: finish when all human players finished (or wait 2.5s after 1st human finishes if solo)
      const humans = this.cars.filter((c) => !c.isBot);
      const anyHumanFinished = humans.some((c) => c.finished);
      const allHumansFinished = humans.length > 0 ? humans.every((c) => c.finished) : this.cars.every((c) => c.finished);
      if (allHumansFinished) {
        this.finishHoldTimer += dt;
        if (!this.result && this.finishHoldTimer > 0.6) {
          this.result = this.buildSummary();
        }
      } else if (anyHumanFinished) {
        this.finishHoldTimer += dt;
        if (!this.result && this.finishHoldTimer > 9.0) {
          this.result = this.buildSummary();
        }
      }
    }

    // Display callouts locally on host / solo
    for (const ev of this.pendingEvents) {
      if (ev.type === 'callout' && ev.text && typeof ev.x === 'number' && typeof ev.y === 'number') {
        this.callouts.add(ev.text, ev.x, ev.y, ev.color);
      }
    }

    // Update camera
    const localCar = this.cars.find((c) => c.id === this.localPlayerId) || this.cars[0];
    if (localCar) {
      const lookX = localCar.x + localCar.vx * 0.16;
      const lookY = localCar.y + localCar.vy * 0.16;
      const targetZoom = 0.92 - Math.min(0.18, Math.abs(localCar.speed) / 2800);
      this.camera.follow(lookX, lookY, targetZoom, dt, 7.5);
    }
    this.camera.update(dt);
  }

  public predictLocal(localPlayerId: string, input: ControlInput, dt: number): void {
    const localCar = this.cars.find((c) => c.id === localPlayerId);
    if (!localCar || this.countdownTimer > 0.3 || this.result) return;
    this.applyCarPhysics(localCar, input, dt);
    this.camera.follow(localCar.x + localCar.vx * 0.15, localCar.y + localCar.vy * 0.15, 0.88, dt, 8);
    this.camera.update(dt);
    this.particles.update(dt);
    this.callouts.update(dt);
  }

  public getSnapshot(): CarSnapshot {
    return {
      countdownTimer: this.countdownTimer,
      raceTime: this.raceTime,
      lapsTotal: this.lapsTotal,
      finishedAll: this.result !== null,
      result: this.result,
      cars: this.cars.map((c) => ({
        id: c.id,
        name: c.name,
        selectionId: c.selectionId,
        colorIndex: c.colorIndex,
        isBot: c.isBot,
        x: c.x,
        y: c.y,
        vx: c.vx,
        vy: c.vy,
        angle: c.angle,
        speed: c.speed,
        steerVisual: c.steerVisual,
        drifting: c.drifting,
        boosting: c.boosting,
        boostMeter: c.boostMeter,
        slipstream: c.slipstream,
        lap: c.lap,
        nextCheckpoint: c.nextCheckpoint,
        totalProgress: c.totalProgress,
        finished: c.finished,
        finishTime: c.finishTime,
        bestLap: c.bestLap,
        position: c.position,
      })),
    };
  }

  public drainEvents(): GameEvent[] {
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  public applySnapshot(snapshot: unknown, events: GameEvent[], localPlayerId: string, _ackSeq: number): void {
    const snap = snapshot as CarSnapshot;
    if (!snap || !Array.isArray(snap.cars)) return;
    this.interpolator.push(Math.round(snap.raceTime * 60), snap);
    this.countdownTimer = snap.countdownTimer;
    this.raceTime = snap.raceTime;
    this.lapsTotal = snap.lapsTotal;
    if (snap.result) this.result = snap.result;

    const bracket = this.interpolator.getBracket();
    for (const sc of snap.cars) {
      let car = this.cars.find((c) => c.id === sc.id);
      if (!car) {
        car = { ...sc, progress: 0, lapStartTime: 0, driftHoldTime: 0, aiLaneOffset: 0 };
        this.cars.push(car);
      }
      if (sc.id === localPlayerId) {
        // Gentle client-side reconciliation on local predicted car
        car.x = reconcileScalar(car.x, sc.x, 0.34);
        car.y = reconcileScalar(car.y, sc.y, 0.34);
        car.vx = lerp(car.vx, sc.vx, 0.45);
        car.vy = lerp(car.vy, sc.vy, 0.45);
        car.angle = lerpAngle(car.angle, sc.angle, 0.45);
      } else if (bracket) {
        const older = bracket.older.cars.find((c) => c.id === sc.id) || sc;
        const newer = bracket.newer.cars.find((c) => c.id === sc.id) || sc;
        car.x = lerp(older.x, newer.x, bracket.alpha);
        car.y = lerp(older.y, newer.y, bracket.alpha);
        car.angle = lerpAngle(older.angle, newer.angle, bracket.alpha);
        car.vx = sc.vx;
        car.vy = sc.vy;
      } else {
        car.x = sc.x;
        car.y = sc.y;
        car.angle = sc.angle;
      }
      car.speed = sc.speed;
      car.steerVisual = sc.steerVisual;
      car.drifting = sc.drifting;
      car.boosting = sc.boosting;
      car.boostMeter = sc.boostMeter;
      car.slipstream = sc.slipstream;
      car.lap = sc.lap;
      car.nextCheckpoint = sc.nextCheckpoint;
      car.totalProgress = sc.totalProgress;
      car.finished = sc.finished;
      car.finishTime = sc.finishTime;
      car.bestLap = sc.bestLap;
      car.position = sc.position;
      car.isBot = sc.isBot;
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
      const shakeMag = Math.min(1, Math.hypot(shakeOff.x, shakeOff.y) / 12);
      this.renderer3d.render({
        ctx2d: ctx,
        width,
        height,
        track: this.track,
        cars: this.cars,
        localCarId: localPlayerId,
        lapsTotal: this.lapsTotal,
        raceTime: this.raceTime,
        callouts: this.callouts,
        shakeAmount: shakeMag,
        dt,
        shockwaveMap: this.shockwaveMap,
      });
    } else {
      renderCarRace({
        ctx,
        width,
        height,
        track: this.track,
        cars: this.cars,
        localCarId: localPlayerId,
        camera: this.camera,
        skids: this.skids,
        particles: this.particles,
        callouts: this.callouts,
        lapsTotal: this.lapsTotal,
        raceTime: this.raceTime,
      });
    }

    const localCar = this.cars.find((c) => c.id === localPlayerId) || this.cars[0];
    hudStateOut.mode = 'car-race';
    hudStateOut.phaseLabel = this.track.name;
    hudStateOut.primaryMetric = localCar ? `${ordinalSuffix(localCar.position)} / ${this.cars.length}` : '—';
    hudStateOut.secondaryMetric = localCar ? `LAP ${Math.min(this.lapsTotal, localCar.lap)}/${this.lapsTotal}` : '';
    hudStateOut.timerText = formatRaceTime(this.raceTime);
    hudStateOut.speedRatio = localCar ? Math.min(1.3, Math.abs(localCar.speed) / 560) : 0;
    hudStateOut.isEngineActive = this.countdownTimer <= 0.3 && !this.result;
    hudStateOut.isJet = false;
    hudStateOut.countdown = this.getCountdownValue();
  }

  public getMatchResult(): MatchSummary | null {
    return this.result;
  }

  // Test inspection helpers
  public getCarsForTest(): CarState[] {
    return this.cars;
  }

  public getTrackForTest(): CarTrackDef {
    return this.track;
  }
}
