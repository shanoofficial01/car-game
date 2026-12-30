import type { SelectableItem } from '../../types/shared';

export interface FighterSpec extends SelectableItem {
  id: 'tyson' | 'ali';
  archetype: string;
  maxHp: number;
  reach: number;
  lightDmg: number;
  heavyDmg: number;
  lightStartup: number;
  lightActive: number;
  lightRecovery: number;
  heavyStartup: number;
  heavyActive: number;
  heavyRecovery: number;
  moveSpeed: number;
  dodgeSpeed: number;
  dodgeIFrames: number;
  counterBonus: number;
  shortsColor: string;
  altShortsColor: string;
  skinTone: string;
  gloveColor: string;
  altGloveColor: string;
}

export const FIGHTER_ROSTER: FighterSpec[] = [
  {
    id: 'tyson',
    name: 'IRON MIKE',
    tagline: 'Mike Tyson-inspired pressure brawler',
    description: 'Explosive short-range hooks & uppercuts with tight peek-a-boo slip defense.',
    archetype: 'PEEK-A-BOO BRAWLER',
    accentColor: '#ff3b6b',
    secondaryColor: '#111827',
    maxHp: 100,
    reach: 98,
    lightDmg: 9,
    heavyDmg: 24,
    lightStartup: 0.09,
    lightActive: 0.09,
    lightRecovery: 0.14,
    heavyStartup: 0.21,
    heavyActive: 0.11,
    heavyRecovery: 0.28,
    moveSpeed: 330,
    dodgeSpeed: 560,
    dodgeIFrames: 0.28,
    counterBonus: 1.25,
    shortsColor: '#111827',
    altShortsColor: '#991b1b',
    skinTone: '#7c4d30',
    gloveColor: '#e11d48',
    altGloveColor: '#ffb703',
    stats: [
      { label: 'PWR', value: 98 },
      { label: 'SPD', value: 84 },
      { label: 'RCH', value: 74 },
    ],
  },
  {
    id: 'ali',
    name: 'THE GREATEST',
    tagline: 'Muhammad Ali-inspired counter-puncher',
    description: 'Blistering long-reach jabs, effortless glide footwork, and lethal counter power.',
    archetype: 'OUTSIDE COUNTER',
    accentColor: '#ffb703',
    secondaryColor: '#f8fafc',
    maxHp: 100,
    reach: 134,
    lightDmg: 8,
    heavyDmg: 18,
    lightStartup: 0.065,
    lightActive: 0.09,
    lightRecovery: 0.11,
    heavyStartup: 0.175,
    heavyActive: 0.1,
    heavyRecovery: 0.22,
    moveSpeed: 395,
    dodgeSpeed: 590,
    dodgeIFrames: 0.25,
    counterBonus: 1.45,
    shortsColor: '#f8fafc',
    altShortsColor: '#0284c7',
    skinTone: '#996543',
    gloveColor: '#dc2626',
    altGloveColor: '#00e5ff',
    stats: [
      { label: 'PWR', value: 82 },
      { label: 'SPD', value: 96 },
      { label: 'RCH', value: 98 },
    ],
  },
];

export function getFighterSpec(id: string): FighterSpec {
  return FIGHTER_ROSTER.find((f) => f.id === id) || FIGHTER_ROSTER[0];
}
