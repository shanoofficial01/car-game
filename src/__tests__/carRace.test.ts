import { describe, expect, it } from 'vitest';
import { CarRaceEngine } from '../games/car-race/engine';
import { getCarSpec } from '../games/car-race/roster';
import { sampleSplineAtProgress } from '../games/spline';
import { createEmptyInput } from '../types/shared';

function makeEngine(selectionId = 'supra', laps = 2, fillWithBots = false) {
  const engine = new CarRaceEngine();
  engine.init({
    trackId: 'coastal',
    seed: 1,
    isHost: true,
    isSolo: true,
    localPlayerId: 'p1',
    participants: [
      {
        id: 'p1',
        name: 'DRIVER',
        isHost: true,
        connected: true,
        ready: true,
        selectionId,
        colorIndex: 0,
        pingMs: 0,
        joinedAt: 0,
        role: 'player',
        queuePosition: 0,
      },
    ],
    spectators: [],
    settings: { laps, rounds: 3, fillWithBots, maxPlayers: 4 },
  });
  return engine;
}

describe('Retro Car Race', () => {
  it('has distinct stats for Supra, BMW E30, and Lamborghini wedge icons', () => {
    const supra = getCarSpec('supra');
    const bmw = getCarSpec('bmw');
    const lambo = getCarSpec('lambo');
    expect(lambo.maxSpeed).toBeGreaterThan(supra.maxSpeed);
    expect(supra.maxSpeed).toBeGreaterThan(bmw.maxSpeed);
    expect(bmw.grip).toBeGreaterThan(supra.grip);
    expect(supra.driftChargeRate).toBeGreaterThan(lambo.driftChargeRate);
  });

  it('drift charges boost meter and nitro increases forward speed', () => {
    const engine = makeEngine('supra', 2, false);
    // Advance past countdown
    for (let i = 0; i < 240; i++) engine.step(1 / 60);

    const car = engine.getCarsForTest()[0];
    car.boostMeter = 20;

    // Accelerate straight then initiate drift
    for (let i = 0; i < 80; i++) {
      engine.setInput('p1', { ...createEmptyInput(), up: true });
      engine.step(1 / 60);
    }
    const baseSpeed = car.speed;

    for (let i = 0; i < 30; i++) {
      engine.setInput('p1', { ...createEmptyInput(), up: true, left: true, action2: true });
      engine.step(1 / 60);
    }
    expect(car.boostMeter).toBeGreaterThan(20);

    // Reposition onto a clean straight segment to compare non-nitro vs nitro speed
    const track = engine.getTrackForTest();
    const s = sampleSplineAtProgress(track.spline, 0.12);
    car.x = s.point.x;
    car.y = s.point.y;
    car.angle = Math.atan2(s.tangent.y, s.tangent.x);
    car.vx = s.tangent.x * 500;
    car.vy = s.tangent.y * 500;
    car.speed = 500;
    car.boostMeter = 100;

    engine.setInput('p1', { ...createEmptyInput(), up: true, boost: true });
    for (let i = 0; i < 30; i++) engine.step(1 / 60);
    expect(car.speed).toBeGreaterThan(560);
    expect(car.boosting).toBe(true);
  });

  it('blocks reverse lap-skipping and validates sequential checkpoints', () => {
    const engine = makeEngine('bmw', 1, false);
    for (let i = 0; i < 240; i++) engine.step(1 / 60);
    const car = engine.getCarsForTest()[0];
    const track = engine.getTrackForTest();

    // Try jumping backward across start line directly to 95% -> 2%
    const backPt = sampleSplineAtProgress(track.spline, 0.95);
    car.x = backPt.point.x;
    car.y = backPt.point.y;
    engine.step(1 / 60);
    expect(car.finished).toBe(false);

    // Walk forward through every checkpoint sequentially
    for (let cp = 1; cp <= 10; cp++) {
      const p = sampleSplineAtProgress(track.spline, (cp % 10) / 10 + 0.01);
      car.x = p.point.x;
      car.y = p.point.y;
      engine.step(1 / 60);
    }

    expect(car.finished).toBe(true);
    // Wait for finish hold timer to emit leaderboard
    for (let i = 0; i < 60; i++) engine.step(1 / 60);
    const result = engine.getMatchResult();
    expect(result).not.toBeNull();
    expect(result?.winnerId).toBe('p1');
    expect(result?.rows[0].rank).toBe(1);
  });
});
