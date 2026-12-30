import { describe, expect, it } from 'vitest';
import { CAR_TRACKS } from '../games/car-race/tracks';
import { JET_TRACKS } from '../games/jet-race/tracks';
import { hasSelfIntersection, projectPointToSpline, sampleSplineAtProgress } from '../games/spline';

describe('Track splines', () => {
  it('all 4 Retro Car Race tracks are clean non-intersecting closed loops', () => {
    expect(CAR_TRACKS).toHaveLength(4);
    for (const track of CAR_TRACKS) {
      expect(track.spline.totalLength).toBeGreaterThan(2000);
      expect(track.spline.points.length).toBeGreaterThan(100);
      expect(hasSelfIntersection(track.spline)).toBe(false);
    }
  });

  it('all 3 Jet Race sky tracks are clean non-intersecting closed loops', () => {
    expect(JET_TRACKS).toHaveLength(3);
    for (const track of JET_TRACKS) {
      expect(track.spline.totalLength).toBeGreaterThan(3000);
      expect(track.spline.points.length).toBeGreaterThan(100);
      expect(hasSelfIntersection(track.spline)).toBe(false);
    }
  });

  it('projectPointToSpline returns accurate lateral offset and normalized progress', () => {
    const track = CAR_TRACKS[0];
    const sample = sampleSplineAtProgress(track.spline, 0.25);
    const offsetPt = {
      x: sample.point.x + sample.normal.x * 42,
      y: sample.point.y + sample.normal.y * 42,
    };
    const proj = projectPointToSpline(track.spline, offsetPt.x, offsetPt.y);
    expect(Math.abs(proj.progress - 0.25)).toBeLessThan(0.03);
    expect(proj.lateralOffset).toBeCloseTo(42, 0);
  });
});
