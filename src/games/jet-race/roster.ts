import type { SelectableItem } from '../../types/shared';

export interface JetSpec extends SelectableItem {
  id: 'falcon' | 'phantom' | 'vanguard';
  cruiseSpeed: number;
  boostSpeed: number;
  turnRate: number;
  maxHp: number;
  rollCooldown: number;
  missileDamage: number;
  wingStyle: 'falcon' | 'phantom' | 'vanguard';
}

export const JET_ROSTER: JetSpec[] = [
  {
    id: 'falcon',
    name: 'F-89 FALCON',
    tagline: 'Balanced supersonic interceptor',
    description: 'Crisp turn rate, fast autocannons, and dependable homing lock-on.',
    accentColor: '#00e5ff',
    secondaryColor: '#ffb703',
    cruiseSpeed: 425,
    boostSpeed: 640,
    turnRate: 2.95,
    maxHp: 100,
    rollCooldown: 3.8,
    missileDamage: 34,
    wingStyle: 'falcon',
    stats: [
      { label: 'SPD', value: 86 },
      { label: 'AGI', value: 88 },
      { label: 'ARM', value: 82 },
    ],
  },
  {
    id: 'phantom',
    name: 'SU-99 PHANTOM',
    tagline: 'Agile delta-wing dogfighter',
    description: 'Out-turns every missile with the fastest barrel-roll shield recharge.',
    accentColor: '#ff3b6b',
    secondaryColor: '#f3f6ff',
    cruiseSpeed: 412,
    boostSpeed: 618,
    turnRate: 3.4,
    maxHp: 90,
    rollCooldown: 2.85,
    missileDamage: 32,
    wingStyle: 'phantom',
    stats: [
      { label: 'SPD', value: 82 },
      { label: 'AGI', value: 98 },
      { label: 'ARM', value: 74 },
    ],
  },
  {
    id: 'vanguard',
    name: 'YF-23 VANGUARD',
    tagline: 'Heavy stealth combat striker',
    description: 'High top speed, armored fuselage, and punishing EMP homing missiles.',
    accentColor: '#ffb703',
    secondaryColor: '#00e5ff',
    cruiseSpeed: 452,
    boostSpeed: 680,
    turnRate: 2.55,
    maxHp: 118,
    rollCooldown: 4.3,
    missileDamage: 42,
    wingStyle: 'vanguard',
    stats: [
      { label: 'SPD', value: 96 },
      { label: 'AGI', value: 76 },
      { label: 'ARM', value: 96 },
    ],
  },
];

export const JET_LIVERIES = [
  ['#6b7785', '#d97706'], // Air Superiority Slate + Amber
  ['#374151', '#b91c1c'], // Navy Aggressor Charcoal + Crimson
  ['#4b5563', '#38bdf8'], // Stealth Titanium + Ice Blue
  ['#cbd5e1', '#1e3a8a'], // Arctic Tactical + Navy
  ['#5c6652', '#e5c158'], // Tactical Olive + Squadron Gold
];

export function getJetSpec(id: string): JetSpec {
  return JET_ROSTER.find((j) => j.id === id) || JET_ROSTER[0];
}
