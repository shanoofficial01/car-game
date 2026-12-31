import type {
  ControlInput,
  GameEvent,
  HudSnapshot,
  MatchSummary,
  PlayerRosterEntry,
  RoomSettings,
} from '../types/shared';

export interface ModeInitConfig {
  trackId: string;
  seed: number;
  isHost: boolean;
  isSolo: boolean;
  participants: PlayerRosterEntry[];
  spectators: PlayerRosterEntry[];
  settings: RoomSettings;
  localPlayerId: string;
}

export interface GameModeEngine {
  init(config: ModeInitConfig): void;
  setInput(playerId: string, input: ControlInput, seq?: number): void;
  step(dt: number): void;
  getSnapshot(): unknown;
  drainEvents(): GameEvent[];
  applySnapshot(snapshot: unknown, events: GameEvent[], localPlayerId: string, ackSeq: number): void;
  predictLocal(localPlayerId: string, input: ControlInput, dt: number): void;
  handlePlayerDisconnect(playerId: string): void;
  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    localPlayerId: string,
    hudStateOut: HudSnapshot
  ): void;
  getMatchResult(): MatchSummary | null;
  getCountdownValue(): number;
  attachCanvas3D?(canvas: HTMLCanvasElement | null): void;
  dispose?(): void;
}
