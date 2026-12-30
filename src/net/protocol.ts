import type {
  ControlInput,
  GameEvent,
  GameModeId,
  LobbyState,
  PlayerRosterEntry,
  RoomSettings,
} from '../types/shared';

export interface PlayerProfile {
  id: string;
  name: string;
  selectionId: string;
}

export interface MatchStartPayload {
  mode: GameModeId;
  trackId: string;
  seed: number;
  participants: string[];
  spectators: string[];
  settings: RoomSettings;
  roster: PlayerRosterEntry[];
}

export type NetMessage =
  | { type: 'hello'; player: PlayerProfile }
  | { type: 'lobby_state'; state: LobbyState }
  | { type: 'player_update'; ready?: boolean; selectionId?: string; name?: string }
  | { type: 'match_start'; payload: MatchStartPayload }
  | { type: 'input'; seq: number; input: ControlInput; clientTime: number }
  | {
      type: 'snapshot';
      tick: number;
      ackSeqs: Record<string, number>;
      state: unknown;
      events: GameEvent[];
    }
  | { type: 'rematch'; seed: number; participants?: string[]; spectators?: string[]; roster?: PlayerRosterEntry[] }
  | { type: 'return_lobby' }
  | { type: 'ping'; ts: number }
  | { type: 'pong'; ts: number }
  | { type: 'peer_notice'; text: string; kind: 'info' | 'warn' | 'disconnect' };
