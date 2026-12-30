import { describe, expect, it } from 'vitest';
import { JetRaceEngine } from '../games/jet-race/engine';
import { createEmptyInput } from '../types/shared';

function makeJetMatch() {
  const engine = new JetRaceEngine();
  engine.init({
    trackId: 'archipelago',
    seed: 1,
    isHost: true,
    isSolo: false,
    localPlayerId: 'p1',
    participants: [
      { id: 'p1', name: 'ALPHA', isHost: true, connected: true, ready: true, selectionId: 'falcon', colorIndex: 0, pingMs: 0, joinedAt: 0, role: 'player', queuePosition: 0 },
      { id: 'p2', name: 'VIPER', isHost: false, connected: true, ready: true, selectionId: 'phantom', colorIndex: 1, pingMs: 0, joinedAt: 1, role: 'player', queuePosition: 0 },
    ],
    spectators: [],
    settings: { laps: 2, rounds: 3, fillWithBots: false, maxPlayers: 4 },
  });
  engine.skipCountdownForTest();
  return engine;
}

describe('Jet Race Combat Racing', () => {
  it('acquires target lock and homing missile deals damage + EMP stun', () => {
    const engine = makeJetMatch();
    const [j1, j2] = engine.getJetsForTest();
    // Line j2 directly ahead of j1 within lock range
    j1.x = 0;
    j1.y = 0;
    j1.angle = 0;
    j2.x = 240;
    j2.y = 0;
    j2.angle = 0;

    for (let i = 0; i < 42; i++) {
      engine.setInput('p1', createEmptyInput());
      engine.setInput('p2', createEmptyInput());
      engine.step(1 / 60);
    }

    expect(j1.lockTargetId).toBe('p2');
    expect(j1.lockProgress).toBe(1);

    const startHp = j2.hp;
    expect(engine.fireMissile(j1)).toBe(true);
    expect(j1.ammo).toBe(2);

    // Step until missile connects
    for (let i = 0; i < 45; i++) {
      engine.step(1 / 60);
    }
    expect(j2.hp).toBeLessThan(startHp);
    expect(j2.stunTimer).toBeGreaterThan(0);
  });

  it('barrel-roll shield deflects incoming projectiles cleanly', () => {
    const engine = makeJetMatch();
    const [j1, j2] = engine.getJetsForTest();
    j1.x = 0;
    j1.y = 0;
    j1.angle = 0;
    j2.x = 180;
    j2.y = 0;
    j2.angle = 0;

    expect(engine.triggerBarrelRoll(j2)).toBe(true);
    const startHp = j2.hp;
    engine.fireCannon(j1);
    for (let i = 0; i < 25; i++) engine.step(1 / 60);
    expect(j2.hp).toBe(startHp);
  });

  it('destroying a jet logs kill-feed entry and respawns it on track', () => {
    const engine = makeJetMatch();
    const [j1, j2] = engine.getJetsForTest();
    j1.x = 0;
    j1.y = 0;
    j1.angle = 0;
    j2.x = 120;
    j2.y = 0;
    j2.angle = 0;
    j2.hp = 10;

    engine.fireCannon(j1);
    for (let i = 0; i < 20; i++) engine.step(1 / 60);
    expect(j2.deaths).toBe(1);
    expect(j1.kills).toBe(1);
    expect(j2.respawnTimer).toBeGreaterThan(0);
    expect(engine.getKillFeedForTest().some((k) => k.text.includes('SHOT DOWN VIPER'))).toBe(true);

    // Advance past respawn timer
    for (let i = 0; i < 110; i++) engine.step(1 / 60);
    expect(j2.respawnTimer).toBeLessThanOrEqual(0);
    expect(j2.hp).toBe(j2.maxHp);
    expect(j2.spawnShield).toBeGreaterThan(0);
  });

  it('pickups restore ammo, boost, and HP when collected', () => {
    const engine = makeJetMatch();
    const [j1] = engine.getJetsForTest();
    const pk = engine.getPickupsForTest()[0];
    j1.ammo = 0;
    j1.boostMeter = 10;
    j1.hp = 30;
    j1.x = pk.x;
    j1.y = pk.y;
    engine.step(1 / 60);
    expect(pk.active).toBe(false);
    if (pk.kind === 'ammo') expect(j1.ammo).toBe(2);
    if (pk.kind === 'boost') expect(j1.boostMeter).toBeGreaterThan(50);
    if (pk.kind === 'repair') expect(j1.hp).toBeGreaterThan(60);
  });
});
