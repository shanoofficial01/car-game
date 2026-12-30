import type { SelectableItem } from '../../types/shared';

export interface CarSpec extends SelectableItem {
  id: 'supra' | 'bmw' | 'lambo';
  maxSpeed: number;
  accel: number;
  turnRate: number;
  grip: number;
  driftGrip: number;
  driftChargeRate: number;
  nitroMultiplier: number;
  offRoadRetention: number;
  bodyStyle: 'supra' | 'bmw' | 'lambo';
}

export const CAR_ROSTER: CarSpec[] = [
  {
    id: 'supra',
    name: 'APEX GT-90',
    tagline: 'Supra-inspired twin-turbo coupe',
    description: 'Balanced curves, iconic hoop wing, and lightning-fast drift boost charging.',
    accentColor: '#ff5d2a',
    secondaryColor: '#ffe08a',
    maxSpeed: 545,
    accel: 465,
    turnRate: 3.15,
    grip: 7.4,
    driftGrip: 2.35,
    driftChargeRate: 1.28,
    nitroMultiplier: 1.32,
    offRoadRetention: 0.66,
    bodyStyle: 'supra',
    stats: [
      { label: 'SPD', value: 88 },
      { label: 'ACC', value: 86 },
      { label: 'DRF', value: 92 },
    ],
  },
  {
    id: 'bmw',
    name: 'BAVARIA E30',
    tagline: 'Classic sports sedan icon',
    description: 'Boxy flared-fender grip monster with sharpest cornering and lowest off-road drag.',
    accentColor: '#00c2ff',
    secondaryColor: '#ff3b6b',
    maxSpeed: 520,
    accel: 505,
    turnRate: 3.45,
    grip: 8.6,
    driftGrip: 2.6,
    driftChargeRate: 1.05,
    nitroMultiplier: 1.28,
    offRoadRetention: 0.78,
    bodyStyle: 'bmw',
    stats: [
      { label: 'SPD', value: 82 },
      { label: 'ACC', value: 94 },
      { label: 'DRF', value: 95 },
    ],
  },
  {
    id: 'lambo',
    name: 'STRATOS V12',
    tagline: 'Vintage wedge supercar',
    description: 'Razor-sharp wedge nose, ferocious top speed, and massive nitro thrust.',
    accentColor: '#ffb703',
    secondaryColor: '#1f2937',
    maxSpeed: 590,
    accel: 445,
    turnRate: 2.9,
    grip: 6.5,
    driftGrip: 2.05,
    driftChargeRate: 1.0,
    nitroMultiplier: 1.4,
    offRoadRetention: 0.56,
    bodyStyle: 'lambo',
    stats: [
      { label: 'SPD', value: 98 },
      { label: 'ACC', value: 84 },
      { label: 'DRF', value: 78 },
    ],
  },
];

export const CAR_LIVERIES = [
  ['#b91c1c', '#f8fafc'], // Renaissance Red Pearl
  ['#d8dee9', '#1d4ed8'], // Alpine Silver / Motorsport Blue
  ['#d99b0a', '#111827'], // Giallo Orion Metallic
  ['#0f5132', '#e2e8f0'], // British Racing Emerald
  ['#1e293b', '#e11d48'], // Obsidian Slate / Crimson
  ['#334155', '#93c5fd'], // Gunmetal Titanium
];

export function getCarSpec(id: string): CarSpec {
  return CAR_ROSTER.find((c) => c.id === id) || CAR_ROSTER[0];
}
