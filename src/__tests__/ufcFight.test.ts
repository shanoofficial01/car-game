import { describe, expect, it } from 'vitest';
import { UfcFightEngine } from '../games/ufc-fight/engine';
import { getFighterSpec } from '../games/ufc-fight/roster';
import { createEmptyInput } from '../types/shared';

function makeFight(rounds = 3) {
  const engine = new UfcFightEngine();
  engine.init({
    trackId: 'octagon',
    seed: 1,
    isHost: true,
    isSolo: false,
    localPlayerId: 'p1',
    participants: [
      { id: 'p1', name: 'MIKE', isHost: true, connected: true, ready: true, selectionId: 'tyson', colorIndex: 0, pingMs: 0, joinedAt: 0, role: 'player', queuePosition: 0 },
      { id: 'p2', name: 'ALI', isHost: false, connected: true, ready: true, selectionId: 'ali', colorIndex: 1, pingMs: 0, joinedAt: 1, role: 'player', queuePosition: 0 },
    ],
    spectators: [],
    settings: { laps: 3, rounds, fillWithBots: false, maxPlayers: 4 },
  });
  engine.skipCountdownForTest();
  return engine;
}

describe('UFC-Style Retro Fight', () => {
  it('models Tyson (heavy power, peek-a-boo) vs Ali (reach, counter bonus)', () => {
    const tyson = getFighterSpec('tyson');
    const ali = getFighterSpec('ali');
    expect(tyson.heavyDmg).toBeGreaterThan(ali.heavyDmg);
    expect(ali.reach).toBeGreaterThan(tyson.reach);
    expect(ali.counterBonus).toBeGreaterThan(tyson.counterBonus);
  });

  it('timed parry negates damage, boosts stamina, and staggers attacker', () => {
    const engine = makeFight();
    const [f1, f2] = engine.getFightersForTest();
    f1.x = -40;
    f2.x = 40;

    // p1 initiates heavy swing (startup 0.21s)
    engine.setInput('p1', { ...createEmptyInput(), action2: true });
    engine.setInput('p2', createEmptyInput());
    engine.step(1 / 60);

    // Wait just before impact, then press block for timed parry window
    for (let i = 0; i < 8; i++) {
      engine.setInput('p1', createEmptyInput());
      engine.step(1 / 60);
    }
    engine.setInput('p2', { ...createEmptyInput(), action3: true });
    for (let i = 0; i < 12; i++) engine.step(1 / 60);

    expect(f2.hp).toBe(f2.maxHp);
    expect(f2.totalParries).toBe(1);
    expect(f1.action).toBe('stun');
  });

  it('dodge i-frames avoid incoming strike cleanly', () => {
    const engine = makeFight();
    const [f1, f2] = engine.getFightersForTest();
    f1.x = -40;
    f2.x = 40;

    engine.setInput('p1', { ...createEmptyInput(), action1: true });
    engine.setInput('p2', { ...createEmptyInput(), boost: true, right: true });
    for (let i = 0; i < 20; i++) {
      engine.step(1 / 60);
      engine.setInput('p1', createEmptyInput());
      engine.setInput('p2', createEmptyInput());
    }
    expect(f2.hp).toBe(f2.maxHp);
  });

  it('triggers knockdown -> rise -> 2nd knockdown KO victory', () => {
    const engine = makeFight();
    const [f1, f2] = engine.getFightersForTest();
    f1.x = -40;
    f2.x = 40;
    f2.hp = 10;

    // 1st Knockdown
    engine.setInput('p1', { ...createEmptyInput(), action2: true });
    engine.setInput('p2', createEmptyInput());
    for (let i = 0; i < 28; i++) {
      engine.step(1 / 60);
      engine.setInput('p1', createEmptyInput());
    }
    expect(f2.roundKnockdowns).toBe(1);
    expect(engine.getMatchResult()).toBeNull();

    // Advance past referee count so f2 rises
    for (let i = 0; i < 260; i++) engine.step(1 / 60);
    expect(f2.hp).toBeGreaterThan(0);
    expect(f2.action).toBe('idle');

    // 2nd Knockdown in same round -> KO!
    f1.x = -40;
    f2.x = 40;
    f2.hp = 8;
    engine.setInput('p1', { ...createEmptyInput(), action1: true });
    for (let i = 0; i < 22; i++) {
      engine.step(1 / 60);
      engine.setInput('p1', createEmptyInput());
    }
    expect(f2.roundKnockdowns).toBe(2);
    const result = engine.getMatchResult();
    expect(result).not.toBeNull();
    expect(result?.winnerId).toBe('p1');
    expect(result?.title).toContain('KNOCKOUT');
  });

  it('awards Judges Decision when round timer expires', () => {
    const engine = makeFight(1);
    const [f1, f2] = engine.getFightersForTest();
    f1.roundDamage = 48;
    f2.roundDamage = 12;
    engine.setRoundTimerForTest(0.05);
    for (let i = 0; i < 10; i++) engine.step(1 / 60);

    const result = engine.getMatchResult();
    expect(result).not.toBeNull();
    expect(result?.winnerId).toBe('p1');
    expect(result?.title).toContain('DECISION');
    expect(result?.scorecard?.p1Total).toBeGreaterThan(result!.scorecard!.p2Total);
  });

  it('kick lands at extended reach (> punch reach) with heavy damage and pushback', () => {
    const engine = makeFight();
    const [f1, f2] = engine.getFightersForTest();
    const tysonReach = getFighterSpec('tyson').reach;
    f1.x = -60;
    f2.x = -60 + tysonReach + 24; // Outside punch reach, inside kick reach (+36)
    const startX = f2.x;

    engine.setInput('p1', { ...createEmptyInput(), action4: true });
    for (let i = 0; i < 24; i++) {
      engine.step(1 / 60);
      engine.setInput('p1', createEmptyInput());
    }
    expect(f2.hp).toBeLessThan(f2.maxHp - 12);
    expect(f2.x).toBeGreaterThan(startX);
  });

  it('double punch connects twice sequentially for greater total damage than a single jab', () => {
    const engine = makeFight();
    const [f1, f2] = engine.getFightersForTest();
    const jabDmg = getFighterSpec('tyson').lightDmg;
    f1.x = -38;
    f2.x = 38;

    engine.setInput('p1', { ...createEmptyInput(), action5: true });
    for (let i = 0; i < 40; i++) {
      engine.step(1 / 60);
      engine.setInput('p1', createEmptyInput());
      // Keep opponent in range after hit 1 pushback
      if (f2.x - f1.x > 88) f2.x = f1.x + 76;
    }
    expect(f2.maxHp - f2.hp).toBeGreaterThan(jabDmg * 2);
  });

  it('forward dive lunges with i-frames and deals impact damage, backward dive retreats safely', () => {
    const engine = makeFight();
    const [f1, f2] = engine.getFightersForTest();
    f1.x = -85;
    f2.x = 55;

    engine.setInput('p1', { ...createEmptyInput(), action6: true, right: true });
    engine.step(1 / 60);
    expect(f1.iFrameTimer).toBeGreaterThan(0);

    for (let i = 0; i < 28; i++) {
      engine.step(1 / 60);
      engine.setInput('p1', createEmptyInput());
    }
    expect(f1.x).toBeGreaterThan(-60);
    expect(f2.hp).toBeLessThan(f2.maxHp);

    // Backward evasive dive
    const engine2 = makeFight();
    const [b1] = engine2.getFightersForTest();
    b1.x = 0;
    engine2.setInput('p1', { ...createEmptyInput(), action6: true, left: true });
    for (let i = 0; i < 22; i++) {
      engine2.step(1 / 60);
      engine2.setInput('p1', createEmptyInput());
    }
    expect(b1.x).toBeLessThan(-60);
  });
});
