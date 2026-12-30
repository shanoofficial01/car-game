import type { TrackOption } from '../../types/shared';

export interface FightArenaDef extends TrackOption {
  id: 'octagon' | 'ring';
  crowdBg: string;
  spotlightColor: string;
  matColor: string;
  matAccent: string;
  trimColor: string;
}

export const FIGHT_ARENAS: FightArenaDef[] = [
  {
    id: 'octagon',
    name: 'VEGAS OCTAGON',
    subtitle: 'Chain-link cage, arena lights & flashbulbs',
    accentColor: '#ff3b6b',
    badge: 'MMA',
    crowdBg: '#0b0f1c',
    spotlightColor: 'rgba(255, 224, 150, 0.14)',
    matColor: '#1f293b',
    matAccent: '#ff3b6b',
    trimColor: '#0f172a',
  },
  {
    id: 'ring',
    name: 'MIDNIGHT BOXING RING',
    subtitle: 'Classic squared circle ropes & championship brass',
    accentColor: '#ffb703',
    badge: 'BOXING',
    crowdBg: '#120d16',
    spotlightColor: 'rgba(0, 229, 255, 0.13)',
    matColor: '#1a273d',
    matAccent: '#ffb703',
    trimColor: '#7f1d1d',
  },
];

export function getFightArena(id: string): FightArenaDef {
  return FIGHT_ARENAS.find((a) => a.id === id) || FIGHT_ARENAS[0];
}
