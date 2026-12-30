import type { TrackOption } from '../../types/shared';
import { buildTrackSpline, type TrackSpline, type Vec2 } from '../spline';

export interface SceneryProp {
  x: number;
  y: number;
  kind: 'palm' | 'pine' | 'building' | 'mesa' | 'cactus' | 'rock' | 'lamp';
  size: number;
  rotation: number;
  color: string;
}

export interface CarTrackDef extends TrackOption {
  id: 'coastal' | 'neon-city' | 'desert-canyon' | 'mountain-touge';
  roadHalfWidth: number;
  gripMultiplier: number;
  offRoadDrag: number;
  bgColor: string;
  secondaryBg: string;
  shoulderColor: string;
  asphaltColor: string;
  asphaltEdge: string;
  curbA: string;
  curbB: string;
  stripeColor: string;
  controlPoints: Vec2[];
  spline: TrackSpline;
  props: SceneryProp[];
}

function makeSeededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generateProps(
  spline: TrackSpline,
  roadHalfWidth: number,
  seed: number,
  kinds: SceneryProp['kind'][],
  palette: string[],
  count: number
): SceneryProp[] {
  const rand = makeSeededRand(seed);
  const props: SceneryProp[] = [];
  const clearance = roadHalfWidth + 68;
  const clearanceSq = clearance * clearance;

  let attempts = 0;
  while (props.length < count && attempts < count * 8) {
    attempts++;
    const idx = Math.floor(rand() * spline.points.length);
    const pt = spline.points[idx];
    const norm = spline.normals[idx];
    const side = rand() < 0.5 ? -1 : 1;
    const dist = clearance + 18 + rand() * 260;
    const x = pt.x + norm.x * side * dist;
    const y = pt.y + norm.y * side * dist;

    // Ensure prop doesn't sit on any other section of the road
    let safe = true;
    for (let i = 0; i < spline.points.length; i += 4) {
      const dx = x - spline.points[i].x;
      const dy = y - spline.points[i].y;
      if (dx * dx + dy * dy < clearanceSq) {
        safe = false;
        break;
      }
    }
    if (!safe) continue;

    props.push({
      x,
      y,
      kind: kinds[Math.floor(rand() * kinds.length)],
      size: 20 + rand() * 34,
      rotation: rand() * Math.PI * 2,
      color: palette[Math.floor(rand() * palette.length)],
    });
  }
  return props;
}

function defineTrack(
  raw: Omit<CarTrackDef, 'spline' | 'props'>,
  seed: number,
  propKinds: SceneryProp['kind'][],
  propPalette: string[],
  propCount: number
): CarTrackDef {
  const spline = buildTrackSpline(raw.controlPoints, 18);
  const props = generateProps(spline, raw.roadHalfWidth, seed, propKinds, propPalette, propCount);
  return { ...raw, spline, props };
}

export const CAR_TRACKS: CarTrackDef[] = [
  defineTrack(
    {
      id: 'coastal',
      name: 'COASTAL HIGHWAY',
      subtitle: 'Sun-drenched sweepers & surfside grip',
      accentColor: '#00e5ff',
      badge: 'FAST',
      roadHalfWidth: 108,
      gripMultiplier: 1.0,
      offRoadDrag: 0.96,
      bgColor: '#0d5e7a',
      secondaryBg: '#d9be7f',
      shoulderColor: '#e5cd92',
      asphaltColor: '#2c3545',
      asphaltEdge: '#f8fafc',
      curbA: '#ff3b6b',
      curbB: '#ffffff',
      stripeColor: '#ffb703',
      controlPoints: [
        { x: -720, y: -420 },
        { x: -200, y: -560 },
        { x: 460, y: -540 },
        { x: 960, y: -280 },
        { x: 1040, y: 240 },
        { x: 660, y: 560 },
        { x: 160, y: 460 },
        { x: -160, y: 620 },
        { x: -780, y: 520 },
        { x: -1020, y: 80 },
      ],
    },
    101,
    ['palm', 'rock'],
    ['#1ca063', '#238c56', '#8d99ae'],
    76
  ),
  defineTrack(
    {
      id: 'neon-city',
      name: 'NEON CITY CIRCUIT',
      subtitle: 'Wet midnight asphalt & downtown chicanes',
      accentColor: '#ff3b6b',
      badge: 'TECH',
      roadHalfWidth: 96,
      gripMultiplier: 0.88,
      offRoadDrag: 0.95,
      bgColor: '#0c1020',
      secondaryBg: '#171f36',
      shoulderColor: '#1f2940',
      asphaltColor: '#1b2232',
      asphaltEdge: '#00e5ff',
      curbA: '#00e5ff',
      curbB: '#ff3b6b',
      stripeColor: '#ffcb3d',
      controlPoints: [
        { x: -860, y: -480 },
        { x: 0, y: -500 },
        { x: 760, y: -480 },
        { x: 940, y: -140 },
        { x: 520, y: -20 },
        { x: 920, y: 260 },
        { x: 760, y: 600 },
        { x: -80, y: 540 },
        { x: -240, y: 220 },
        { x: -840, y: 420 },
        { x: -1020, y: 40 },
      ],
    },
    202,
    ['building', 'lamp'],
    ['#18223d', '#243054', '#162c44', '#2e1e3d'],
    84
  ),
  defineTrack(
    {
      id: 'desert-canyon',
      name: 'DESERT CANYON',
      subtitle: 'Red-rock mesas & long nitro straights',
      accentColor: '#ffb703',
      badge: 'DRIFT',
      roadHalfWidth: 100,
      gripMultiplier: 0.94,
      offRoadDrag: 0.965,
      bgColor: '#b55633',
      secondaryBg: '#943c22',
      shoulderColor: '#d98c53',
      asphaltColor: '#36323a',
      asphaltEdge: '#fde68a',
      curbA: '#ffb703',
      curbB: '#7f1d1d',
      stripeColor: '#fef3c7',
      controlPoints: [
        { x: -940, y: -460 },
        { x: -300, y: -560 },
        { x: 420, y: -560 },
        { x: 1020, y: -420 },
        { x: 1080, y: 120 },
        { x: 540, y: 240 },
        { x: 240, y: 600 },
        { x: -460, y: 660 },
        { x: -980, y: 380 },
        { x: -640, y: 40 },
      ],
    },
    303,
    ['mesa', 'cactus', 'rock'],
    ['#7f2d1b', '#9a3b20', '#2d6a4f', '#6b4226'],
    82
  ),
  defineTrack(
    {
      id: 'mountain-touge',
      name: 'MOUNTAIN TOUGE',
      subtitle: 'Twilight alpine hairpins for chained drifts',
      accentColor: '#10f5a0',
      badge: 'TOUGE',
      roadHalfWidth: 86,
      gripMultiplier: 0.95,
      offRoadDrag: 0.94,
      bgColor: '#14262e',
      secondaryBg: '#1e353d',
      shoulderColor: '#364d52',
      asphaltColor: '#252c36',
      asphaltEdge: '#e2e8f0',
      curbA: '#10f5a0',
      curbB: '#ffffff',
      stripeColor: '#fbbf24',
      controlPoints: [
        { x: -860, y: -580 },
        { x: -160, y: -620 },
        { x: 640, y: -560 },
        { x: 1060, y: -240 },
        { x: 740, y: 40 },
        { x: 1040, y: 380 },
        { x: 640, y: 660 },
        { x: 40, y: 420 },
        { x: -400, y: 700 },
        { x: -980, y: 460 },
        { x: -700, y: 60 },
        { x: -1080, y: -220 },
      ],
    },
    404,
    ['pine', 'rock'],
    ['#1b4d3e', '#246652', '#52606d'],
    96
  ),
];

export function getCarTrack(id: string): CarTrackDef {
  return CAR_TRACKS.find((t) => t.id === id) || CAR_TRACKS[0];
}
