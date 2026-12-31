import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  cameraModeLabel,
  createDefaultSettings,
  cycleCameraMode,
  getSettings,
  resetSettingsForTest,
  subscribeSettings,
  updateSettings,
} from '../engine/settings';
import { getJetAltitude, getTrackElevation, getTrackSlope } from '../games/car-race/elevation';

const CAR_TRACKS = ['coastal', 'neon-city', 'desert-canyon', 'mountain-touge'] as const;
const JET_TRACKS = ['archipelago', 'storm-valley', 'orbital-canyon'] as const;

describe('3D track elevation & jet altitude periodicity', () => {
  it('wraps car track elevation seamlessly across [0, 1)', () => {
    for (const trackId of CAR_TRACKS) {
      const h0 = getTrackElevation(trackId, 0);
      const h1 = getTrackElevation(trackId, 1);
      const hNeg = getTrackElevation(trackId, -0.25);
      const hPos = getTrackElevation(trackId, 0.75);
      expect(h0).toBeCloseTo(h1, 6);
      expect(hNeg).toBeCloseTo(hPos, 6);

      // Verify smooth continuity around the loop (no sudden jumps)
      let prev = h0;
      for (let i = 1; i <= 100; i++) {
        const cur = getTrackElevation(trackId, i / 100);
        expect(Number.isFinite(cur)).toBe(true);
        expect(Math.abs(cur - prev)).toBeLessThan(2.5);
        prev = cur;
      }

      expect(Number.isFinite(getTrackSlope(trackId, 0.3))).toBe(true);
    }
  });

  it('wraps jet flight corridor altitude seamlessly across [0, 1)', () => {
    for (const trackId of JET_TRACKS) {
      const a0 = getJetAltitude(trackId, 0);
      const a1 = getJetAltitude(trackId, 1);
      expect(a0).toBeCloseTo(a1, 6);

      let prev = a0;
      for (let i = 1; i <= 100; i++) {
        const cur = getJetAltitude(trackId, i / 100);
        expect(Number.isFinite(cur)).toBe(true);
        expect(cur).toBeGreaterThan(10);
        expect(Math.abs(cur - prev)).toBeLessThan(4.5);
        prev = cur;
      }
    }
  });

  it('returns safe defaults for unknown track IDs', () => {
    expect(getTrackElevation('unknown-track', 0.4)).toBe(0);
    expect(getJetAltitude('unknown-sky', 0.4)).toBe(40);
  });
});

describe('Game settings store', () => {
  beforeEach(() => {
    resetSettingsForTest();
  });

  it('provides sane default settings', () => {
    const defaults = createDefaultSettings();
    expect(defaults.cameraMode).toBe('chase');
    expect(defaults.touchLayout).toBe('buttons');
    expect(defaults.steerSensitivity).toBe(1.0);
    expect(defaults.graphicsQuality).toBe('high');
    expect(defaults.sfxVolume).toBe(0.85);
    expect(defaults.crtFilter).toBe(false);
  });

  it('clamps numeric settings and ignores invalid values', () => {
    const clampedHigh = updateSettings({ steerSensitivity: 4.5, sfxVolume: 2.2 });
    expect(clampedHigh.steerSensitivity).toBe(1.6);
    expect(clampedHigh.sfxVolume).toBe(1);

    const clampedLow = updateSettings({ steerSensitivity: 0.1, sfxVolume: -0.5 });
    expect(clampedLow.steerSensitivity).toBe(0.6);
    expect(clampedLow.sfxVolume).toBe(0);

    const invalid = updateSettings({
      steerSensitivity: Number.NaN,
      sfxVolume: Number.POSITIVE_INFINITY,
    });
    expect(invalid.steerSensitivity).toBe(0.6);
    expect(invalid.sfxVolume).toBe(0);
  });

  it('cycles camera modes in order chase -> close -> hood -> chase', () => {
    expect(getSettings().cameraMode).toBe('chase');
    expect(cameraModeLabel('chase')).toBe('CHASE');

    expect(cycleCameraMode()).toBe('close');
    expect(cameraModeLabel('close')).toBe('CLOSE');

    expect(cycleCameraMode()).toBe('hood');
    expect(cameraModeLabel('hood')).toBe('HOOD');

    expect(cycleCameraMode()).toBe('chase');
  });

  it('notifies subscribers on updates and stops notifying after unsubscribe', () => {
    const listener = vi.fn();
    const unsub = subscribeSettings(listener);

    updateSettings({ touchLayout: 'joystick', autoAccelerate: true });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ touchLayout: 'joystick', autoAccelerate: true }),
    );

    unsub();
    updateSettings({ graphicsQuality: 'medium' });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
