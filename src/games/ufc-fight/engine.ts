import { Camera2D } from '../../engine/camera';
import { FloatingTextManager } from '../../engine/canvasUtils';
import { ParticleSystem } from '../../engine/particles';
import { lerp, SnapshotInterpolator } from '../../net/sync';
import {
  type ControlInput,
  createEmptyInput,
  type FightScorecardRound,
  type GameEvent,
  type HudSnapshot,
  type MatchSummary,
} from '../../types/shared';
import type { GameModeEngine, ModeInitConfig } from '../types';
import { getFightArena, type FightArenaDef } from './arenas';
import { renderUfcFight, type FighterAction, type FighterRenderState } from './renderer';
import { FIGHTER_ROSTER, getFighterSpec } from './roster';

const ARENA_BOUND = 370;
const MIN_SEPARATION = 74;
const ROUND_LENGTH_SEC = 60;
const PARRY_WINDOW_SEC = 0.2;

interface FighterState extends FighterRenderState {
  isBot: boolean;
  hasHitThisSwing: boolean;
  blockPressedTime: number;
  prevBlockHeld: boolean;
  prevLightHeld: boolean;
  prevHeavyHeld: boolean;
  prevKickHeld: boolean;
  prevDoubleHeld: boolean;
  prevDiveHeld: boolean;
  prevDodgeHeld: boolean;
  dodgeDir: number;
  diveDir: number;
  roundDamage: number;
  totalParries: number;
}

interface FightSnapshot {
  countdownTimer: number;
  round: number;
  totalRounds: number;
  roundTimer: number;
  refCount: number;
  bannerText: string;
  timeSec: number;
  result: MatchSummary | null;
  f1: FighterState;
  f2: FighterState;
  roundsHistory: FightScorecardRound[];
}

export class UfcFightEngine implements GameModeEngine {
  private arena: FightArenaDef = getFightArena('octagon');
  private f1!: FighterState;
  private f2!: FighterState;
  private inputs = new Map<string, ControlInput>();
  private spectatorIds: string[] = [];
  private particles = new ParticleSystem();
  private callouts = new FloatingTextManager();
  private camera = new Camera2D();
  private interpolator = new SnapshotInterpolator<FightSnapshot>();
  private pendingEvents: GameEvent[] = [];

  private localPlayerId = '';
  private round = 1;
  private totalRounds = 3;
  private roundTimer = ROUND_LENGTH_SEC;
  private countdownTimer = 2.6;
  private lastCountdownInt = 3;
  private knockdownTarget: FighterState | null = null;
  private knockdownTimer = 0;
  private refCount = 0;
  private bannerText = '';
  private bannerTimer = 0;
  private roundBreakTimer = 0;
  private timeSec = 0;
  private roundsHistory: FightScorecardRound[] = [];
  private result: MatchSummary | null = null;
  private aiDecisionTimer = 0;
  private aiDesiredMove = 0;

  private makeFighter(
    id: string,
    name: string,
    selectionId: string,
    side: 0 | 1,
    isBot: boolean,
    isMirror: boolean
  ): FighterState {
    const spec = getFighterSpec(selectionId);
    return {
      id,
      name,
      selectionId: spec.id,
      side,
      isMirror,
      isBot,
      x: side === 0 ? -155 : 155,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      displayHp: spec.maxHp,
      stamina: 100,
      facing: side === 0 ? 1 : -1,
      action: 'idle',
      actionTimer: 0,
      actionDuration: 0,
      iFrameTimer: 0,
      counterTimer: 0,
      roundKnockdowns: 0,
      totalKnockdowns: 0,
      parryFlash: 0,
      hitFlash: 0,
      hasHitThisSwing: false,
      blockPressedTime: -99,
      prevBlockHeld: false,
      prevLightHeld: false,
      prevHeavyHeld: false,
      prevKickHeld: false,
      prevDoubleHeld: false,
      prevDiveHeld: false,
      prevDodgeHeld: false,
      dodgeDir: 0,
      diveDir: 0,
      roundDamage: 0,
      totalParries: 0,
    };
  }

  public init(config: ModeInitConfig): void {
    this.arena = getFightArena(config.trackId);
    this.localPlayerId = config.localPlayerId;
    this.totalRounds = config.settings.rounds === 1 ? 1 : 3;
    this.round = 1;
    this.roundTimer = ROUND_LENGTH_SEC;
    this.countdownTimer = 2.6;
    this.lastCountdownInt = 3;
    this.knockdownTarget = null;
    this.knockdownTimer = 0;
    this.refCount = 0;
    this.bannerText = '';
    this.bannerTimer = 0;
    this.roundBreakTimer = 0;
    this.timeSec = 0;
    this.roundsHistory = [];
    this.result = null;
    this.particles.clear();
    this.callouts.clear();
    this.pendingEvents = [];
    this.interpolator.clear();
    this.inputs.clear();
    this.spectatorIds = config.spectators.map((s) => s.id);

    const p1 = config.participants[0];
    const p2 = config.participants[1];

    const p1Sel = p1?.selectionId || 'tyson';
    const p2Sel = p2?.selectionId || (p1Sel === 'tyson' ? 'ali' : 'tyson');

    this.f1 = this.makeFighter(
      p1?.id || 'bot-0',
      p1?.name || 'IRON MIKE',
      p1Sel,
      0,
      Boolean(p1?.isBot),
      false
    );
    this.f2 = this.makeFighter(
      p2?.id || 'bot-1',
      p2?.name || (p2Sel === 'ali' ? 'ALI BOT' : 'MIKE BOT'),
      p2Sel,
      1,
      p2 ? Boolean(p2.isBot) : true,
      p1Sel === p2Sel
    );

    this.camera.snapTo(0, 10, 0.96);
  }

  public setInput(playerId: string, input: ControlInput): void {
    this.inputs.set(playerId, { ...input });
  }

  public getCountdownValue(): number {
    if (this.countdownTimer > 0.3) return Math.ceil(this.countdownTimer - 0.3);
    if (this.countdownTimer > -0.5) return 0;
    return -1;
  }

  public handlePlayerDisconnect(playerId: string): void {
    if (this.result) return;
    if (this.f1.id === playerId) {
      this.endFightByKo(this.f2, this.f1, 'FORFEIT — OPPONENT DISCONNECTED');
    } else if (this.f2.id === playerId) {
      this.endFightByKo(this.f1, this.f2, 'FORFEIT — OPPONENT DISCONNECTED');
    }
  }

  private computeBotInput(bot: FighterState, opp: FighterState, dt: number): ControlInput {
    const spec = getFighterSpec(bot.selectionId);
    const dist = Math.abs(opp.x - bot.x);
    const toOpp = opp.x > bot.x ? 1 : -1;
    const inp = createEmptyInput();

    this.aiDecisionTimer -= dt;
    if (this.aiDecisionTimer <= 0) {
      this.aiDecisionTimer = 0.24 + Math.random() * 0.32;
      if (spec.id === 'tyson') {
        this.aiDesiredMove = dist > spec.reach - 16 ? toOpp : 0;
      } else {
        this.aiDesiredMove = dist > spec.reach - 10 ? toOpp : dist < 86 ? -toOpp : 0;
      }
    }

    if (this.aiDesiredMove < 0) inp.left = true;
    if (this.aiDesiredMove > 0) inp.right = true;

    // Defend or slip against telegraphed strikes
    if ((opp.action === 'heavy_startup' || opp.action === 'kick_startup') && dist < spec.reach + 44) {
      if (Math.random() < 0.45) inp.action3 = true;
      else if (Math.random() < 0.25) {
        inp.boost = true;
        inp.left = toOpp > 0;
        inp.right = toOpp < 0;
      }
    }

    if (bot.stamina > 28) {
      if (opp.action === 'stun' || opp.action === 'exhausted') {
        if (dist <= spec.reach + 8 && Math.random() < 0.45) inp.action5 = true;
        else if (dist <= spec.reach + 36) inp.action4 = true;
      } else if (dist > spec.reach + 28 && dist < 210 && Math.random() < 0.012) {
        // Mix in forward flying dive lunge to close distance
        inp.action6 = true;
        inp.left = toOpp < 0;
        inp.right = toOpp > 0;
      } else if (dist <= spec.reach + 36 && dist > spec.reach + 4 && Math.random() < 0.025) {
        inp.action4 = true; // roundhouse kick at mid-long range
      } else if (dist <= spec.reach + 10) {
        const r = Math.random();
        if (r < (spec.id === 'ali' ? 0.055 : 0.032)) inp.action1 = true;
        else if (r < 0.068) inp.action5 = true; // double punch 1-2
        else if (r < (spec.id === 'tyson' ? 0.098 : 0.084)) inp.action2 = true;
        else if (r < 0.112) inp.action4 = true;
      }
    }
    return inp;
  }

  private startAction(f: FighterState, action: FighterAction, duration: number): void {
    f.action = action;
    f.actionTimer = duration;
    f.actionDuration = duration;
    f.hasHitThisSwing = false;
  }

  private updateFighter(f: FighterState, opp: FighterState, input: ControlInput, dt: number): void {
    const spec = getFighterSpec(f.selectionId);

    if (f.displayHp > f.hp) {
      f.displayHp = Math.max(f.hp, f.displayHp - dt * 36);
    }

    f.iFrameTimer = Math.max(0, f.iFrameTimer - dt);
    f.counterTimer = Math.max(0, f.counterTimer - dt);
    f.parryFlash = Math.max(0, f.parryFlash - dt * 3.5);
    f.hitFlash = Math.max(0, f.hitFlash - dt * 6);

    if (f.action === 'knockdown' || f.action === 'ko' || f.action === 'rising') {
      if (f.action === 'rising') {
        f.actionTimer -= dt;
        if (f.actionTimer <= 0) f.action = 'idle';
      }
      return;
    }

    f.facing = opp.x >= f.x ? 1 : -1;

    const blockJustPressed = input.action3 && !f.prevBlockHeld;
    const lightJustPressed = input.action1 && !f.prevLightHeld;
    const heavyJustPressed = input.action2 && !f.prevHeavyHeld;
    const kickJustPressed = input.action4 && !f.prevKickHeld;
    const doubleJustPressed = input.action5 && !f.prevDoubleHeld;
    const diveJustPressed = input.action6 && !f.prevDiveHeld;
    const dodgeJustPressed = (input.boost || input.down) && !f.prevDodgeHeld;

    f.prevBlockHeld = input.action3;
    f.prevLightHeld = input.action1;
    f.prevHeavyHeld = input.action2;
    f.prevKickHeld = input.action4;
    f.prevDoubleHeld = input.action5;
    f.prevDiveHeld = input.action6;
    f.prevDodgeHeld = input.boost || input.down;

    if (blockJustPressed) {
      f.blockPressedTime = this.timeSec;
    }

    const regenRate = f.action === 'block' ? 5 : f.action === 'exhausted' ? 30 : 20;
    f.stamina = Math.min(100, f.stamina + regenRate * dt);

    if (f.actionTimer > 0) {
      f.actionTimer -= dt;
      if (f.action === 'dodge') {
        f.x += f.dodgeDir * spec.dodgeSpeed * dt;
      } else if (f.action === 'dive_active') {
        const isForwardDive = f.diveDir === f.facing;
        const diveSpeed = isForwardDive ? 560 : 520;
        f.x += f.diveDir * diveSpeed * dt;
        if (isForwardDive) {
          this.checkDiveContact(f, opp);
        }
      }

      if (f.action === 'light_active') {
        this.checkStrikeHit(f, opp, 'light');
      } else if (f.action === 'heavy_active') {
        this.checkStrikeHit(f, opp, 'heavy');
      } else if (f.action === 'kick_active') {
        this.checkStrikeHit(f, opp, 'kick');
      } else if (f.action === 'double_hit1') {
        this.checkStrikeHit(f, opp, 'double1');
      } else if (f.action === 'double_hit2') {
        this.checkStrikeHit(f, opp, 'double2');
      }

      if (f.actionTimer <= 0) {
        if (f.action === 'light_startup') this.startAction(f, 'light_active', spec.lightActive);
        else if (f.action === 'light_active') this.startAction(f, 'light_recovery', spec.lightRecovery);
        else if (f.action === 'heavy_startup') this.startAction(f, 'heavy_active', spec.heavyActive);
        else if (f.action === 'heavy_active') this.startAction(f, 'heavy_recovery', spec.heavyRecovery);
        else if (f.action === 'kick_startup') this.startAction(f, 'kick_active', 0.12);
        else if (f.action === 'kick_active') this.startAction(f, 'kick_recovery', 0.22);
        else if (f.action === 'double_startup') {
          f.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, f.x + f.facing * 12));
          this.startAction(f, 'double_hit1', 0.08);
        } else if (f.action === 'double_hit1') {
          this.startAction(f, 'double_mid', 0.06);
        } else if (f.action === 'double_mid') {
          f.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, f.x + f.facing * 16));
          this.pendingEvents.push({ type: 'sfx', sfx: 'whoosh_heavy' });
          this.startAction(f, 'double_hit2', 0.1); // resets hasHitThisSwing cleanly!
        } else if (f.action === 'double_hit2') {
          this.startAction(f, 'double_recovery', 0.2);
        } else if (f.action === 'dive_startup') {
          this.startAction(f, 'dive_active', 0.26);
        } else if (f.action === 'dive_active') {
          this.startAction(f, 'dive_recovery', 0.22);
        } else {
          f.action = 'idle';
        }
      }
      f.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, f.x));
      return;
    }

    // Initiate moves from free state
    if (diveJustPressed && f.stamina >= 22) {
      f.stamina -= 22;
      const moveAxis = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      f.diveDir = moveAxis !== 0 ? moveAxis : f.facing;
      const isBackDive = f.diveDir !== f.facing;
      f.iFrameTimer = isBackDive ? 0.3 : 0.22;
      if (isBackDive) f.counterTimer = 0.55;
      this.startAction(f, 'dive_startup', 0.08);
      this.pendingEvents.push({ type: 'sfx', sfx: 'whoosh_heavy' });
      return;
    }

    if (dodgeJustPressed && f.stamina >= 16) {
      f.stamina -= 16;
      const moveAxis = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      f.dodgeDir = moveAxis !== 0 ? moveAxis : -f.facing;
      f.iFrameTimer = spec.dodgeIFrames;
      f.counterTimer = 0.58;
      this.startAction(f, 'dodge', 0.24);
      this.pendingEvents.push({ type: 'sfx', sfx: 'whoosh_light' });
      return;
    }

    if (doubleJustPressed && f.stamina >= 24) {
      f.stamina -= 24;
      this.startAction(f, 'double_startup', 0.08);
      this.pendingEvents.push({ type: 'sfx', sfx: 'whoosh_light' });
      return;
    }

    if (kickJustPressed && f.stamina >= 20) {
      f.stamina -= 20;
      this.startAction(f, 'kick_startup', 0.14);
      this.pendingEvents.push({ type: 'sfx', sfx: 'whoosh_heavy' });
      return;
    }

    if (heavyJustPressed && f.stamina >= 22) {
      f.stamina -= 22;
      this.startAction(f, 'heavy_startup', spec.heavyStartup);
      this.pendingEvents.push({ type: 'sfx', sfx: 'whoosh_heavy' });
      if (f.stamina <= 1) {
        f.action = 'exhausted';
        f.actionTimer = 1.1;
      }
      return;
    }

    if (lightJustPressed && f.stamina >= 9) {
      f.stamina -= 9;
      this.startAction(f, 'light_startup', spec.lightStartup);
      this.pendingEvents.push({ type: 'sfx', sfx: 'whoosh_light' });
      return;
    }

    if (input.action3) {
      f.action = 'block';
      return;
    }

    const move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (move !== 0) {
      f.action = 'walk';
      f.x += move * spec.moveSpeed * dt;
    } else {
      f.action = 'idle';
    }
    f.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, f.x));
  }

  private checkDiveContact(attacker: FighterState, defender: FighterState): void {
    if (attacker.hasHitThisSwing) return;
    if (defender.action === 'knockdown' || defender.action === 'ko' || defender.iFrameTimer > 0) return;
    const dist = Math.abs(defender.x - attacker.x);
    if (dist > 94) return;
    this.applyHit(attacker, defender, 16, true, 'FLYING DIVE!', 58, 22);
  }

  private checkStrikeHit(
    attacker: FighterState,
    defender: FighterState,
    kind: 'light' | 'heavy' | 'kick' | 'double1' | 'double2'
  ): void {
    if (attacker.hasHitThisSwing) return;
    if (defender.action === 'knockdown' || defender.action === 'ko' || defender.iFrameTimer > 0) return;

    const atkSpec = getFighterSpec(attacker.selectionId);
    const dist = Math.abs(defender.x - attacker.x);
    const reachBonus = kind === 'kick' ? 36 : kind === 'heavy' || kind === 'double2' ? 12 : 4;
    if (dist > atkSpec.reach + reachBonus) return;

    if (Math.sign(defender.x - attacker.x) !== attacker.facing && dist > 16) return;

    let baseDmg = atkSpec.lightDmg;
    let isHeavyFeel = false;
    let push = 20;
    let blockDrain = 6;
    let label = '';

    if (kind === 'heavy') {
      baseDmg = atkSpec.heavyDmg;
      isHeavyFeel = true;
      push = 46;
      blockDrain = 16;
      label = atkSpec.id === 'tyson' ? 'UPPERCUT!' : 'CRACK!';
    } else if (kind === 'kick') {
      baseDmg = atkSpec.id === 'tyson' ? 18 : 19;
      isHeavyFeel = true;
      push = 54;
      blockDrain = 22;
      label = 'HEAD KICK!';
    } else if (kind === 'double1') {
      baseDmg = atkSpec.lightDmg;
      push = 14;
      blockDrain = 6;
    } else if (kind === 'double2') {
      baseDmg = Math.round(atkSpec.heavyDmg * 0.78);
      isHeavyFeel = true;
      push = 42;
      blockDrain = 15;
      label = '1-2 COMBO!';
    }

    this.applyHit(attacker, defender, baseDmg, isHeavyFeel, label, push, blockDrain);
  }

  private applyHit(
    attacker: FighterState,
    defender: FighterState,
    baseDmg: number,
    isHeavy: boolean,
    label: string,
    push: number,
    blockDrain: number
  ): void {
    attacker.hasHitThisSwing = true;
    const atkSpec = getFighterSpec(attacker.selectionId);
    const impactX = (attacker.x + defender.x) * 0.5;
    const impactY = 48;

    // Timed PERFECT PARRY check
    const parryActive =
      defender.action === 'block' && this.timeSec - defender.blockPressedTime <= PARRY_WINDOW_SEC;
    if (parryActive) {
      defender.parryFlash = 1.0;
      defender.stamina = Math.min(100, defender.stamina + 18);
      defender.counterTimer = 0.75;
      defender.totalParries++;
      attacker.action = 'stun';
      attacker.actionTimer = 0.48;
      attacker.actionDuration = 0.48;
      this.particles.ring(impactX, impactY, '#fbbf24', 14, 72, 0.3);
      this.callouts.add('PARRY!', defender.x, -48, '#fbbf24', 1.25);
      this.pendingEvents.push({ type: 'sfx', sfx: 'parry' });
      this.camera.triggerHitStop(0.06);
      this.camera.addShake(0.28);
      return;
    }

    // Standard Block mitigation
    if (defender.action === 'block') {
      const chip = baseDmg * 0.25;
      defender.hp = Math.max(1, defender.hp - chip);
      defender.stamina = Math.max(0, defender.stamina - blockDrain);
      defender.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, defender.x + attacker.facing * (isHeavy ? 26 : 12)));
      this.particles.burst(impactX, impactY, 6, '#38bdf8', 60, 180, 'spark', 3.5, 0.22);
      this.pendingEvents.push({ type: 'sfx', sfx: 'impact_light' });
      if (defender.stamina <= 0) {
        defender.action = 'exhausted';
        defender.actionTimer = 1.15;
        this.callouts.add('GUARD BREAK!', defender.x, -52, '#ef4444', 1.15);
      }
      return;
    }

    // Clean Hit!
    const isCounter =
      attacker.counterTimer > 0 ||
      defender.action === 'light_startup' ||
      defender.action === 'heavy_startup' ||
      defender.action === 'kick_startup';
    const mult = isCounter ? atkSpec.counterBonus : 1.0;
    const damage = Math.round(baseDmg * mult);
    if (isCounter) attacker.counterTimer = 0;

    defender.hp = Math.max(0, defender.hp - damage);
    attacker.roundDamage += damage;
    defender.hitFlash = 1.0;
    defender.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, defender.x + attacker.facing * push));
    defender.action = 'stun';
    defender.actionTimer = isHeavy ? 0.34 : 0.16;
    defender.actionDuration = defender.actionTimer;

    this.particles.burst(impactX, impactY, isHeavy ? 16 : 8, isCounter ? '#fbbf24' : '#ef4444', 90, 290, 'spark', 4, 0.28);
    this.particles.burst(impactX, impactY - 12, isHeavy ? 10 : 4, '#e0f2fe', 60, 200, 'sweat', 3.2, 0.4);
    this.pendingEvents.push({ type: 'sfx', sfx: isHeavy ? 'impact_heavy' : 'impact_light' });
    this.camera.addShake(isHeavy ? 0.42 : 0.18);
    if (isHeavy || isCounter) this.camera.triggerHitStop(0.05);

    if (isCounter) {
      this.callouts.add(`COUNTER! -${damage}`, defender.x, -54, '#fbbf24', 1.2);
    } else if (label) {
      this.callouts.add(`${label} -${damage}`, defender.x, -48, '#f87171', 1.08);
    }

    if (defender.hp <= 0) {
      this.triggerKnockdown(attacker, defender);
    }
  }

  private triggerKnockdown(attacker: FighterState, defender: FighterState): void {
    defender.roundKnockdowns++;
    defender.totalKnockdowns++;
    defender.action = 'knockdown';
    defender.actionTimer = 0;
    this.knockdownTarget = defender;
    this.knockdownTimer = 0;
    this.refCount = 0;
    this.camera.addShake(0.75);
    this.camera.triggerHitStop(0.12);
    this.pendingEvents.push({ type: 'knockdown', targetId: defender.id, sfx: 'impact_heavy' });

    const isKo = defender.roundKnockdowns >= 2 || defender.totalKnockdowns >= 3;
    this.bannerText = isKo ? 'KNOCKOUT!' : 'KNOCKDOWN!';
    this.bannerTimer = 2.6;

    if (isKo) {
      defender.action = 'ko';
      this.endFightByKo(
        attacker,
        defender,
        defender.roundKnockdowns >= 2 ? 'KNOCKOUT (2ND KD IN ROUND)' : 'TKO (3 KNOCKDOWNS)'
      );
    }
  }

  private recordRoundScorecard(): void {
    const p1Dmg = this.f1.roundDamage + this.f2.roundKnockdowns * 35;
    const p2Dmg = this.f2.roundDamage + this.f1.roundKnockdowns * 35;
    let p1Score = 10;
    let p2Score = 10;
    if (p1Dmg > p2Dmg) {
      p2Score = Math.max(7, 9 - this.f2.roundKnockdowns);
    } else if (p2Dmg > p1Dmg) {
      p1Score = Math.max(7, 9 - this.f1.roundKnockdowns);
    }
    this.roundsHistory.push({
      round: this.round,
      p1Score,
      p2Score,
      p1Knockdowns: this.f1.roundKnockdowns,
      p2Knockdowns: this.f2.roundKnockdowns,
      p1Damage: this.f1.roundDamage,
      p2Damage: this.f2.roundDamage,
    });
  }

  private endFightByKo(winner: FighterState, loser: FighterState, reason: string): void {
    this.recordRoundScorecard();
    this.pendingEvents.push({ type: 'ko', targetId: winner.id, sfx: 'ko_bell' });
    this.result = this.buildSummary(winner, loser, reason);
  }

  private endFightByDecision(): void {
    const p1Total = this.roundsHistory.reduce((acc, r) => acc + r.p1Score, 0);
    const p2Total = this.roundsHistory.reduce((acc, r) => acc + r.p2Score, 0);
    let winner = this.f1;
    let loser = this.f2;
    let reason = `UNANIMOUS DECISION (${p1Total}–${p2Total})`;
    if (p2Total > p1Total) {
      winner = this.f2;
      loser = this.f1;
      reason = `UNANIMOUS DECISION (${p2Total}–${p1Total})`;
    } else if (p1Total === p2Total) {
      winner = this.f1.hp >= this.f2.hp ? this.f1 : this.f2;
      loser = winner === this.f1 ? this.f2 : this.f1;
      reason = `SPLIT DECISION (${p1Total}–${p2Total})`;
    }
    this.pendingEvents.push({ type: 'sfx', sfx: 'ko_bell' });
    this.result = this.buildSummary(winner, loser, reason);
  }

  private buildSummary(winner: FighterState, loser: FighterState, reason: string): MatchSummary {
    const p1Total = this.roundsHistory.reduce((a, r) => a + r.p1Score, 0);
    const p2Total = this.roundsHistory.reduce((a, r) => a + r.p2Score, 0);
    const s1 = getFighterSpec(winner.selectionId);
    const s2 = getFighterSpec(loser.selectionId);

    return {
      mode: 'ufc-fight',
      title: reason.includes('KO') ? 'KNOCKOUT VICTORY' : 'OFFICIAL DECISION',
      subtitle: `${this.arena.name} · ${reason}`,
      winnerId: winner.id,
      winnerName: winner.name,
      loserId: loser.id,
      reason,
      rows: [
        {
          playerId: winner.id,
          name: winner.name,
          selectionId: winner.selectionId,
          selectionName: s1.name,
          rank: 1,
          isBot: winner.isBot,
          primaryStatLabel: 'HP Left',
          primaryStatValue: `${Math.round(winner.hp)}%`,
          secondaryStatLabel: 'Parries / KD',
          secondaryStatValue: `${winner.totalParries} / ${loser.totalKnockdowns}`,
          accentColor: s1.accentColor,
        },
        {
          playerId: loser.id,
          name: loser.name,
          selectionId: loser.selectionId,
          selectionName: s2.name,
          rank: 2,
          isBot: loser.isBot,
          primaryStatLabel: 'HP Left',
          primaryStatValue: `${Math.round(loser.hp)}%`,
          secondaryStatLabel: 'Parries / KD',
          secondaryStatValue: `${loser.totalParries} / ${winner.totalKnockdowns}`,
          accentColor: s2.accentColor,
        },
      ],
      scorecard: {
        p1Name: this.f1.name,
        p2Name: this.f2.name,
        p1Total,
        p2Total,
        rounds: this.roundsHistory,
      },
    };
  }

  public step(dt: number): void {
    this.timeSec += dt;
    this.particles.update(dt);
    this.callouts.update(dt);
    const hitStopped = this.camera.update(dt);
    if (hitStopped) return;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0 && !this.result) {
        this.bannerText = '';
      }
    }

    if (this.result) return;

    if (this.knockdownTarget) {
      this.knockdownTimer += dt;
      const nextCount = Math.min(6, Math.floor(this.knockdownTimer * 1.45) + 1);
      if (nextCount > this.refCount) {
        this.refCount = nextCount;
        this.pendingEvents.push({ type: 'countdown', value: nextCount });
      }
      if (this.knockdownTimer >= 3.2) {
        const kd = this.knockdownTarget;
        this.knockdownTarget = null;
        this.refCount = 0;
        kd.hp = Math.round(kd.maxHp * 0.38);
        kd.displayHp = kd.hp;
        kd.stamina = 65;
        this.startAction(kd, 'rising', 0.45);
        this.bannerText = 'FIGHT!';
        this.bannerTimer = 1.0;
      }
      return;
    }

    if (this.roundBreakTimer > 0) {
      this.roundBreakTimer -= dt;
      if (this.roundBreakTimer <= 0) {
        this.round++;
        this.roundTimer = ROUND_LENGTH_SEC;
        this.f1.x = -155;
        this.f2.x = 155;
        this.f1.hp = Math.min(this.f1.maxHp, this.f1.hp + 20);
        this.f2.hp = Math.min(this.f2.maxHp, this.f2.hp + 20);
        this.f1.stamina = 100;
        this.f2.stamina = 100;
        this.f1.roundKnockdowns = 0;
        this.f2.roundKnockdowns = 0;
        this.f1.roundDamage = 0;
        this.f2.roundDamage = 0;
        this.bannerText = '';
        this.bannerTimer = 0;
        this.countdownTimer = 2.0;
        this.lastCountdownInt = 3;
      }
      return;
    }

    if (this.countdownTimer > -0.5) {
      this.countdownTimer -= dt;
      const cv = this.getCountdownValue();
      if (cv > 0 && cv < this.lastCountdownInt) {
        this.lastCountdownInt = cv;
        this.pendingEvents.push({ type: 'countdown', value: cv });
      } else if (cv === 0 && this.lastCountdownInt !== 0) {
        this.lastCountdownInt = 0;
        this.bannerText = '';
        this.bannerTimer = 0;
        this.pendingEvents.push({ type: 'go' });
      }
      return;
    }

    this.roundTimer -= dt;
    if (this.roundTimer <= 0) {
      this.roundTimer = 0;
      this.recordRoundScorecard();
      if (this.round >= this.totalRounds) {
        this.endFightByDecision();
      } else {
        this.bannerText = `END OF ROUND ${this.round}`;
        this.bannerTimer = 2.0;
        this.roundBreakTimer = 2.2;
        this.pendingEvents.push({ type: 'round_end', sfx: 'ko_bell' });
      }
      return;
    }

    const i1 = this.f1.isBot ? this.computeBotInput(this.f1, this.f2, dt) : this.inputs.get(this.f1.id) || createEmptyInput();
    const i2 = this.f2.isBot ? this.computeBotInput(this.f2, this.f1, dt) : this.inputs.get(this.f2.id) || createEmptyInput();

    this.updateFighter(this.f1, this.f2, i1, dt);
    this.updateFighter(this.f2, this.f1, i2, dt);

    const gap = this.f2.x - this.f1.x;
    if (Math.abs(gap) < MIN_SEPARATION) {
      const push = (MIN_SEPARATION - Math.abs(gap)) * 0.5;
      const sign = gap >= 0 ? 1 : -1;
      this.f1.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, this.f1.x - sign * push));
      this.f2.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, this.f2.x + sign * push));
    }

    const midX = (this.f1.x + this.f2.x) * 0.5;
    const dist = Math.abs(this.f2.x - this.f1.x);
    const zoom = Math.max(0.76, Math.min(1.06, 1.12 - dist / 1450));
    this.camera.follow(midX * 0.6, 10, zoom, dt, 7);
  }

  public predictLocal(localPlayerId: string, input: ControlInput, dt: number): void {
    const me = this.f1.id === localPlayerId ? this.f1 : this.f2.id === localPlayerId ? this.f2 : null;
    if (!me || this.countdownTimer > 0.3 || this.result) return;
    if (me.action === 'idle' || me.action === 'walk') {
      const move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      me.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, me.x + move * getFighterSpec(me.selectionId).moveSpeed * dt));
    }
    this.particles.update(dt);
    this.callouts.update(dt);
    this.camera.update(dt);
  }

  public getSnapshot(): FightSnapshot {
    return {
      countdownTimer: this.countdownTimer,
      round: this.round,
      totalRounds: this.totalRounds,
      roundTimer: this.roundTimer,
      refCount: this.refCount,
      bannerText: this.bannerText,
      timeSec: this.timeSec,
      result: this.result,
      f1: { ...this.f1 },
      f2: { ...this.f2 },
      roundsHistory: [...this.roundsHistory],
    };
  }

  public drainEvents(): GameEvent[] {
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  public applySnapshot(snapshot: unknown): void {
    const snap = snapshot as FightSnapshot;
    if (!snap || !snap.f1 || !snap.f2) return;
    this.interpolator.push(Math.round(snap.timeSec * 60), snap);
    const bracket = this.interpolator.getBracket();

    this.countdownTimer = snap.countdownTimer;
    this.round = snap.round;
    this.totalRounds = snap.totalRounds;
    this.roundTimer = snap.roundTimer;
    this.refCount = snap.refCount;
    this.bannerText = snap.bannerText;
    this.timeSec = snap.timeSec;
    this.roundsHistory = snap.roundsHistory;
    if (snap.result) this.result = snap.result;

    if (bracket) {
      const f1x = lerp(bracket.older.f1.x, bracket.newer.f1.x, bracket.alpha);
      const f2x = lerp(bracket.older.f2.x, bracket.newer.f2.x, bracket.alpha);
      this.f1 = { ...snap.f1, x: f1x };
      this.f2 = { ...snap.f2, x: f2x };
    } else {
      this.f1 = { ...snap.f1 };
      this.f2 = { ...snap.f2 };
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    localPlayerId: string,
    hudStateOut: HudSnapshot
  ): void {
    const qIdx = this.spectatorIds.indexOf(localPlayerId);
    const isSpec = qIdx >= 0;

    renderUfcFight({
      ctx,
      width,
      height,
      arena: this.arena,
      f1: this.f1,
      f2: this.f2,
      camera: this.camera,
      particles: this.particles,
      callouts: this.callouts,
      round: this.round,
      totalRounds: this.totalRounds,
      roundTimer: this.roundTimer,
      refCount: this.refCount,
      bannerText: this.bannerText,
      timeSec: this.timeSec,
      localPlayerId,
      isSpectator: isSpec,
    });

    hudStateOut.mode = 'ufc-fight';
    hudStateOut.phaseLabel = this.arena.name;
    hudStateOut.primaryMetric = `RND ${this.round}/${this.totalRounds}`;
    hudStateOut.secondaryMetric = `${Math.ceil(Math.max(0, this.roundTimer))}s`;
    hudStateOut.timerText = `${Math.ceil(Math.max(0, this.roundTimer))}s`;
    hudStateOut.speedRatio = 0;
    hudStateOut.isEngineActive = false;
    hudStateOut.isSpectator = isSpec;
    hudStateOut.spectatorQueueText = isSpec ? `SPECTATING — #${qIdx + 1} IN QUEUE` : '';
    hudStateOut.countdown = this.getCountdownValue();
  }

  public getMatchResult(): MatchSummary | null {
    return this.result;
  }

  public getFightersForTest(): [FighterState, FighterState] {
    return [this.f1, this.f2];
  }

  public skipCountdownForTest(): void {
    this.countdownTimer = -1;
    this.lastCountdownInt = 0;
    this.bannerText = '';
    this.bannerTimer = 0;
  }

  public setRoundTimerForTest(seconds: number): void {
    this.roundTimer = seconds;
  }
}

export { FIGHTER_ROSTER };
