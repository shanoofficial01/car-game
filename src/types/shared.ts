export type GameModeId = 'car-race' | 'jet-race' | 'ufc-fight';
export type TransportKind = 'peerjs' | 'websocket' | 'local-tab';
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';
export type RoomPhase = 'lobby' | 'playing' | 'results';

export interface PlayerRosterEntry {
  id: string;
  name: string;
  isHost: boolean;
  isBot?: boolean;
  connected: boolean;
  ready: boolean;
  selectionId: string;
  colorIndex: number;
  pingMs: number;
  joinedAt: number;
  role: 'player' | 'spectator';
  queuePosition: number;
}

export interface RoomSettings {
  laps: number;
  rounds: number;
  fillWithBots: boolean;
  maxPlayers: number;
}

export interface LobbyState {
  roomCode: string;
  hostId: string;
  mode: GameModeId;
  trackId: string;
  settings: RoomSettings;
  phase: RoomPhase;
  players: PlayerRosterEntry[];
  transport: TransportKind;
  wsUrl?: string;
}

export interface ControlInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  /** Primary action: Nitro (car) / Cannon (jet) / Light Jab (fight) */
  action1: boolean;
  /** Secondary action: Drift (car) / Homing Missile (jet) / Heavy Hook-Uppercut (fight) */
  action2: boolean;
  /** Tertiary action: Brake (car) / Barrel Roll Shield (jet) / Block & Parry (fight) */
  action3: boolean;
  /** Fourth action: Roundhouse Kick (fight) */
  action4: boolean;
  /** Fifth action: Double Punch 1-2 Combo (fight) */
  action5: boolean;
  /** Sixth action: Dive / Flying Lunge (fight) */
  action6: boolean;
  /** Boost / Dodge action: Spacebar */
  boost: boolean;
}

export function createEmptyInput(): ControlInput {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    action1: false,
    action2: false,
    action3: false,
    action4: false,
    action5: false,
    action6: false,
    boost: false,
  };
}

export interface GameEvent {
  type:
    | 'countdown'
    | 'go'
    | 'sfx'
    | 'callout'
    | 'kill_feed'
    | 'shake'
    | 'hit_stop'
    | 'finish'
    | 'ko'
    | 'knockdown'
    | 'round_end'
    | 'notice';
  sfx?:
    | 'drift'
    | 'nitro'
    | 'cannon'
    | 'missile'
    | 'lock'
    | 'explosion'
    | 'impact_light'
    | 'impact_heavy'
    | 'whoosh_light'
    | 'whoosh_heavy'
    | 'parry'
    | 'ko_bell'
    | 'victory'
    | 'pickup'
    | 'checkpoint'
    | 'lap'
    | 'emp';
  text?: string;
  color?: string;
  value?: number;
  x?: number;
  y?: number;
  targetId?: string;
}

export interface MatchResultRow {
  playerId: string;
  name: string;
  selectionId: string;
  selectionName: string;
  rank: number;
  isBot?: boolean;
  primaryStatLabel: string;
  primaryStatValue: string;
  secondaryStatLabel?: string;
  secondaryStatValue?: string;
  score?: number;
  accentColor: string;
}

export interface FightScorecardRound {
  round: number;
  p1Score: number;
  p2Score: number;
  p1Knockdowns: number;
  p2Knockdowns: number;
  p1Damage: number;
  p2Damage: number;
}

export interface MatchSummary {
  mode: GameModeId;
  title: string;
  subtitle: string;
  winnerId: string | null;
  winnerName: string;
  reason?: string;
  rows: MatchResultRow[];
  scorecard?: {
    p1Name: string;
    p2Name: string;
    p1Total: number;
    p2Total: number;
    rounds: FightScorecardRound[];
  };
  loserId?: string | null;
}

export interface HudSnapshot {
  mode: GameModeId;
  phaseLabel: string;
  primaryMetric: string;
  secondaryMetric: string;
  timerText: string;
  speedRatio: number;
  isEngineActive: boolean;
  isJet?: boolean;
  isSpectator?: boolean;
  spectatorQueueText?: string;
  killFeed?: Array<{ text: string; color: string; age: number }>;
  countdown: number;
}

export interface StatBar {
  label: string;
  value: number;
}

export interface SelectableItem {
  id: string;
  name: string;
  tagline: string;
  description: string;
  accentColor: string;
  secondaryColor: string;
  stats: StatBar[];
}

export interface TrackOption {
  id: string;
  name: string;
  subtitle: string;
  accentColor: string;
  badge: string;
}
