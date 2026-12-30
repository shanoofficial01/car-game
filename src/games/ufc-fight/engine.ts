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
  prevDodgeHeld: boolean;
  dodgeDir: number;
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

  private isHost = true;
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
      prevDodgeHeld: false,
      dodgeDir: 0,
      roundDamage: 0,
      totalParries: 0,
    };
  }

  public init(config: ModeInitConfig): void {
    this.arena = getFightArena(config.trackId);
    this.isHost = config.isHost;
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

    this.camera.snapTo(0, 10, 0.92);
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
      this.aiDecisionTimer = 0.25 + Math.random() * 0.35;
      if (spec.id === 'tyson') {
        this.aiDesiredMove = dist > spec.reach - 16 ? toOpp : 0;
      } else {
        this.aiDesiredMove = dist > spec.reach - 10 ? toOpp : dist < 86 ? -toOpp : 0;
      }
    }

    if (this.aiDesiredMove < 0) inp.left = true;
    if (this.aiDesiredMove > 0) inp.right = true;

    // Defend against incoming heavy swings
    if (opp.action === 'heavy_startup' && dist < spec.reach + 30) {
      if (Math.random() < 0.48) inp.action3 = true;
      else if (Math.random() < 0.3) {
        inp.boost = true;
        inp.left = toOpp > 0;
        inp.right = toOpp < 0;
      }
    }

    if (dist <= spec.reach + 10 && bot.stamina > 24) {
      if (opp.action === 'stun' || opp.action === 'exhausted') {
        inp.action2 = true;
      } else if (Math.random() < (spec.id === 'ali' ? 0.065 : 0.04)) {
        inp.action1 = true;
      } else if (Math.random() < (spec.id === 'tyson' ? 0.036 : 0.02)) {
        inp.action2 = true;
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

    // Smooth yellow damage drain trail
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
    const dodgeJustPressed = (input.boost || input.down) && !f.prevDodgeHeld;

    f.prevBlockHeld = input.action3;
    f.prevLightHeld = input.action1;
    f.prevHeavyHeld = input.action2;
    f.prevDodgeHeld = input.boost || input.down;

    if (blockJustPressed) {
      f.blockPressedTime = this.timeSec;
    }

    // Stamina regen
    const regenRate = f.action === 'block' ? 5 : f.action === 'exhausted' ? 30 : 20;
    f.stamina = Math.min(100, f.stamina + regenRate * dt);

    if (f.actionTimer > 0) {
      f.actionTimer -= dt;
      if (f.action === 'dodge') {
        f.x += f.dodgeDir * spec.dodgeSpeed * dt;
      }
      if (f.action === 'light_active' || f.action === 'heavy_active') {
        this.checkStrikeHit(f, opp, f.action === 'heavy_active');
      }
      if (f.actionTimer <= 0) {
        if (f.action === 'light_startup') this.startAction(f, 'light_active', spec.lightActive);
        else if (f.action === 'light_active') this.startAction(f, 'light_recovery', spec.lightRecovery);
        else if (f.action === 'heavy_startup') this.startAction(f, 'heavy_active', spec.heavyActive);
        else if (f.action === 'heavy_active') this.startAction(f, 'heavy_recovery', spec.heavyRecovery);
        else f.action = 'idle';
      }
      f.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, f.x));
      return;
    }

    // Free state: initiate dodge, attacks, block, or footwork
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

  private checkStrikeHit(attacker: FighterState, defender: FighterState, isHeavy: boolean): void {
    if (attacker.hasHitThisSwing) return;
    if (defender.action === 'knockdown' || defender.action === 'ko' || defender.iFrameTimer > 0) return;

    const atkSpec = getFighterSpec(attacker.selectionId);
    const dist = Math.abs(defender.x - attacker.x);
    if (dist > atkSpec.reach + (isHeavy ? 12 : 4)) return;

    // Must be facing defender
    if (Math.sign(defender.x - attacker.x) !== attacker.facing && dist > 16) return;

    attacker.hasHitThisSwing = true;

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
      this.particles.ring(impactX, impactY, '#ffb703', 14, 72, 0.3);
      this.callouts.add('PARRY!', defender.x, -48, '#ffb703', 1.25);
      this.pendingEvents.push({ type: 'sfx', sfx: 'parry' });
      this.camera.triggerHitStop(0.06);
      this.camera.addShake(0.28);
      return;
    }

    // Standard Block mitigation
    if (defender.action === 'block') {
      const baseDmg = isHeavy ? atkSpec.heavyDmg : atkSpec.lightDmg;
      const chip = baseDmg * 0.25;
      defender.hp = Math.max(1, defender.hp - chip);
      defender.stamina = Math.max(0, defender.stamina - (isHeavy ? 16 : 6));
      defender.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, defender.x + attacker.facing * (isHeavy ? 26 : 12)));
      this.particles.burst(impactX, impactY, 6, '#00e5ff', 60, 180, 'spark', 3.5, 0.22);
      this.pendingEvents.push({ type: 'sfx', sfx: 'impact_light' });
      if (defender.stamina <= 0) {
        defender.action = 'exhausted';
        defender.actionTimer = 1.15;
        this.callouts.add('GUARD BREAK!', defender.x, -52, '#ff3b6b', 1.15);
      }
      return;
    }

    // Clean Hit!
    const isCounter = attacker.counterTimer > 0 || defender.action === 'light_startup' || defender.action === 'heavy_startup';
    const mult = isCounter ? atkSpec.counterBonus : 1.0;
    const damage = Math.round((isHeavy ? atkSpec.heavyDmg : atkSpec.lightDmg) * mult);
    if (isCounter) attacker.counterTimer = 0;

    defender.hp = Math.max(0, defender.hp - damage);
    attacker.roundDamage += damage;
    defender.hitFlash = 1.0;
    defender.x = Math.max(-ARENA_BOUND, Math.min(ARENA_BOUND, defender.x + attacker.facing * (isHeavy ? 46 : 20)));
    defender.action = 'stun';
    defender.actionTimer = isHeavy ? 0.34 : 0.18;
    defender.actionDuration = defender.actionTimer;

    this.particles.burst(impactX, impactY, isHeavy ? 16 : 8, isCounter ? '#ffb703' : '#ff3b6b', 90, 290, 'spark', 4, 0.28);
    this.particles.burst(impactX, impactY - 12, isHeavy ? 10 : 4, '#e0f2fe', 60, 200, 'sweat', 3.2, 0.4);
    this.pendingEvents.push({ type: 'sfx', sfx: isHeavy ? 'impact_heavy' : 'impact_light' });
    this.camera.addShake(isHeavy ? 0.44 : 0.18);
    if (isHeavy || isCounter) this.camera.triggerHitStop(0.055);

    if (isCounter) {
      this.callouts.add(`COUNTER! -${damage}`, defender.x, -54, '#ffb703', 1.2);
    } else if (isHeavy) {
      this.callouts.add(`${atkSpec.id === 'tyson' ? 'UPPERCUT!' : 'CRACK!'} -${damage}`, defender.x, -48, '#ff3b6b', 1.1);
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
      this.endFightByKo(attacker, defender, defender.roundKnockdowns >= 2 ? 'KNOCKOUT (2ND KD IN ROUND)' : 'TKO (3 KNOCKDOWNS)');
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

    // Handle active knockdown count & rise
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

    // Between rounds transition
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

    // Push-box separation so fighters cannot overlap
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

  // Test helpers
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
