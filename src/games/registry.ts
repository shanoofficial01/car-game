import type { GameModeId, SelectableItem, TrackOption } from '../types/shared';
import { CarRaceEngine } from './car-race/engine';
import { CAR_ROSTER } from './car-race/roster';
import { CAR_TRACKS } from './car-race/tracks';
import { JetRaceEngine } from './jet-race/engine';
import { JET_ROSTER } from './jet-race/roster';
import { JET_TRACKS } from './jet-race/tracks';
import type { GameModeEngine } from './types';
import { FIGHT_ARENAS } from './ufc-fight/arenas';
import { UfcFightEngine } from './ufc-fight/engine';
import { FIGHTER_ROSTER } from './ufc-fight/roster';

export interface GameModeMeta {
  id: GameModeId;
  title: string;
  shortTitle: string;
  subtitle: string;
  accentColor: string;
  tags: string[];
  rosterLabel: string;
  trackLabel: string;
  roster: SelectableItem[];
  tracks: TrackOption[];
  controlsLegend: Array<{ keys: string; label: string }>;
  touchLabels: {
    action1: string;
    action2: string;
    action3: string;
    boost: string;
    action4?: string;
    action5?: string;
    action6?: string;
  };
}

export const GAME_MODES: GameModeMeta[] = [
  {
    id: 'car-race',
    title: 'RETRO CAR RACE',
    shortTitle: 'CAR RACE',
    subtitle: 'Drift-boost street racing with Supra, BMW E30, and vintage wedge icons across 4 circuits.',
    accentColor: '#ff5d2a',
    tags: ['3 CARS', '4 TRACKS', 'DRIFT + NITRO'],
    rosterLabel: 'Select Car',
    trackLabel: 'Select Track',
    roster: CAR_ROSTER,
    tracks: CAR_TRACKS,
    controlsLegend: [
      { keys: 'WASD / Arrows', label: 'Drive & Steer' },
      { keys: 'Shift / K / E', label: 'Drift (Charges Boost)' },
      { keys: 'Space / J', label: 'Nitro Boost' },
      { keys: 'S / L', label: 'Brake / Reverse' },
    ],
    touchLabels: {
      action1: 'NITRO',
      action2: 'DRIFT',
      action3: 'BRAKE',
      boost: 'BOOST',
    },
  },
  {
    id: 'jet-race',
    title: 'JET RACE',
    shortTitle: 'JET RACE',
    subtitle: 'Supersonic combat racing through sky rings with homing missiles, EMP stuns, and barrel-roll shields.',
    accentColor: '#00e5ff',
    tags: ['3 JETS', '3 SKIES', 'LOCK-ON COMBAT'],
    rosterLabel: 'Select Fighter Jet',
    trackLabel: 'Select Sky Biome',
    roster: JET_ROSTER,
    tracks: JET_TRACKS,
    controlsLegend: [
      { keys: 'WASD / Arrows', label: 'Steer & Throttle' },
      { keys: 'J / Z', label: 'Autocannon' },
      { keys: 'K / X', label: 'Homing Missile' },
      { keys: 'L / C', label: 'Barrel Roll Shield' },
      { keys: 'Space', label: 'Afterburner Boost' },
    ],
    touchLabels: {
      action1: 'CANNON',
      action2: 'MISSILE',
      action3: 'ROLL',
      boost: 'BURNER',
    },
  },
  {
    id: 'ufc-fight',
    title: 'UFC / BOXING FIGHT',
    shortTitle: 'FIGHT',
    subtitle: 'Heavyweight 1v1 combat: Tyson pressure brawler vs Ali counter-puncher with kicks, dives, 1-2 combos & parries.',
    accentColor: '#ffb703',
    tags: ['KICK · DIVE', '2× COMBO', 'PARRY & KO'],
    rosterLabel: 'Select Fighter',
    trackLabel: 'Select Arena',
    roster: FIGHTER_ROSTER,
    tracks: FIGHT_ARENAS,
    controlsLegend: [
      { keys: 'A / D or ← / →', label: 'Footwork' },
      { keys: 'J / Z', label: 'Light Jab' },
      { keys: 'K / X', label: 'Heavy Hook / Uppercut' },
      { keys: 'I / R', label: 'Double Punch (1-2)' },
      { keys: 'U / Q', label: 'Roundhouse Kick' },
      { keys: 'O / F', label: 'Dive / Flying Lunge' },
      { keys: 'L / C', label: 'Block (Tap = Parry)' },
      { keys: 'Space / S', label: 'Slip / Dodge' },
    ],
    touchLabels: {
      action1: 'JAB',
      action2: 'HEAVY',
      action3: 'PARRY',
      boost: 'SLIP',
      action4: 'KICK',
      action5: '2× HIT',
      action6: 'DIVE',
    },
  },
];

export function getModeMeta(id: GameModeId): GameModeMeta {
  return GAME_MODES.find((m) => m.id === id) || GAME_MODES[0];
}

export function createGameEngine(id: GameModeId): GameModeEngine {
  switch (id) {
    case 'car-race':
      return new CarRaceEngine();
    case 'jet-race':
      return new JetRaceEngine();
    case 'ufc-fight':
      return new UfcFightEngine();
  }
}
