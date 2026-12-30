import type { TrackOption } from '../../types/shared';
import { buildTrackSpline, type TrackSpline, type Vec2 } from '../spline';

export interface SkyLandmark {
  x: number;
  y: number;
  radius: number;
  kind: 'island' | 'cloud' | 'peak' | 'pylon' | 'star';
  color: string;
}

export interface JetTrackDef extends TrackOption {
  id: 'archipelago' | 'storm-valley' | 'orbital-canyon';
  skyTop: string;
  skyBottom: string;
  gateColor: string;
  gateGlow: string;
  ambientLightning: boolean;
  controlPoints: Vec2[];
  spline: TrackSpline;
  landmarks: SkyLandmark[];
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildSkyTrack(
  raw: Omit<JetTrackDef, 'spline' | 'landmarks'>,
  seed: number,
  landmarkKind: SkyLandmark['kind'],
  palette: string[]
): JetTrackDef {
  const spline = buildTrackSpline(raw.controlPoints, 18);
  const rand = seededRand(seed);
  const landmarks: SkyLandmark[] = [];
  for (let i = 0; i < 62; i++) {
    landmarks.push({
      x: spline.minX - 650 + rand() * (spline.maxX - spline.minX + 1300),
      y: spline.minY - 650 + rand() * (spline.maxY - spline.minY + 1300),
      radius: 40 + rand() * 115,
      kind: i % 3 === 0 ? 'cloud' : landmarkKind,
      color: palette[Math.floor(rand() * palette.length)],
    });
  }
  return { ...raw, spline, landmarks };
}

export const JET_TRACKS: JetTrackDef[] = [
  buildSkyTrack(
    {
      id: 'archipelago',
      name: 'SUNSET ARCHIPELAGO',
      subtitle: 'Golden islands over a crimson-sapphire ocean',
      accentColor: '#ffb703',
      badge: 'OPEN',
      skyTop: '#0d2b4e',
      skyBottom: '#7a2e46',
      gateColor: '#00e5ff',
      gateGlow: 'rgba(0, 229, 255, 0.35)',
      ambientLightning: false,
      controlPoints: [
        { x: -1150, y: -620 },
        { x: -240, y: -880 },
        { x: 760, y: -740 },
        { x: 1380, y: -220 },
        { x: 1220, y: 520 },
        { x: 460, y: 840 },
        { x: -220, y: 540 },
        { x: -940, y: 780 },
        { x: -1420, y: 180 },
      ],
    },
    501,
    'island',
    ['#1e6f5c', '#29bb89', '#c88a4b', '#e6b87c']
  ),
  buildSkyTrack(
    {
      id: 'storm-valley',
      name: 'STORM VALLEY',
      subtitle: 'Thunderheads, jagged peaks & lightning flashes',
      accentColor: '#00e5ff',
      badge: 'STORM',
      skyTop: '#0f172a',
      skyBottom: '#26354d',
      gateColor: '#ffb703',
      gateGlow: 'rgba(255, 183, 3, 0.38)',
      ambientLightning: true,
      controlPoints: [
        { x: -1200, y: -680 },
        { x: -300, y: -720 },
        { x: 540, y: -920 },
        { x: 1340, y: -480 },
        { x: 1020, y: 140 },
        { x: 1320, y: 680 },
        { x: 460, y: 920 },
        { x: -460, y: 760 },
        { x: -1180, y: 420 },
        { x: -860, y: -120 },
      ],
    },
    602,
    'peak',
    ['#334155', '#475569', '#1e293b', '#64748b']
  ),
  buildSkyTrack(
    {
      id: 'orbital-canyon',
      name: 'ORBITAL CANYON',
      subtitle: 'High-altitude starfield & plasma relay gates',
      accentColor: '#ff3b6b',
      badge: 'HYPER',
      skyTop: '#070a18',
      skyBottom: '#1c1538',
      gateColor: '#ff3b6b',
      gateGlow: 'rgba(255, 59, 107, 0.42)',
      ambientLightning: false,
      controlPoints: [
        { x: -1300, y: -560 },
        { x: -480, y: -940 },
        { x: 520, y: -880 },
        { x: 1360, y: -540 },
        { x: 1460, y: 260 },
        { x: 760, y: 760 },
        { x: -140, y: 960 },
        { x: -1020, y: 620 },
        { x: -1440, y: 80 },
      ],
    },
    703,
    'pylon',
    ['#2a3a64', '#382a59', '#00e5ff', '#ff3b6b']
  ),
];

export function getJetTrack(id: string): JetTrackDef {
  return JET_TRACKS.find((t) => t.id === id) || JET_TRACKS[0];
}
