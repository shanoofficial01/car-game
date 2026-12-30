import type {
  ConnectionStatus,
  ControlInput,
  GameEvent,
  GameModeId,
  LobbyState,
  MatchSummary,
  PlayerRosterEntry,
  RoomSettings,
  TransportKind,
} from '../types/shared';
import { LocalChannelTransport } from './localChannelTransport';
import { PeerJSTransport } from './peerTransport';
import type { MatchStartPayload, NetMessage, PlayerProfile } from './protocol';
import type { NetworkTransport, TransportConfig } from './transport';
import { WebSocketTransport } from './wsTransport';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export function buildInviteUrl(
  roomCode: string,
  transport: TransportKind,
  wsUrl?: string,
  baseHref?: string
): string {
  const originUrl =
    baseHref || (typeof window !== 'undefined' ? window.location.href.split('?')[0] : 'http://localhost:5173/');
  const url = new URL(originUrl);
  url.searchParams.set('room', roomCode.toUpperCase());
  if (transport !== 'peerjs') {
    url.searchParams.set('transport', transport);
  }
  if (transport === 'websocket' && wsUrl) {
    url.searchParams.set('ws', wsUrl);
  }
  return url.toString();
}

export function createTransport(config: TransportConfig): NetworkTransport {
  switch (config.kind) {
    case 'websocket':
      return new WebSocketTransport(config);
    case 'local-tab':
      return new LocalChannelTransport();
    case 'peerjs':
    default:
      return new PeerJSTransport(config);
  }
}

export function defaultSelectionForMode(mode: GameModeId): string {
  switch (mode) {
    case 'car-race':
      return 'supra';
    case 'jet-race':
      return 'falcon';
    case 'ufc-fight':
      return 'tyson';
  }
}

export function defaultTrackForMode(mode: GameModeId): string {
  switch (mode) {
    case 'car-race':
      return 'coastal';
    case 'jet-race':
      return 'archipelago';
    case 'ufc-fight':
      return 'octagon';
  }
}

export function computeUfcRotation(
  players: PlayerRosterEntry[],
  winnerId: string | null,
  loserId: string | null
): { participants: string[]; spectators: string[]; updatedPlayers: PlayerRosterEntry[] } {
  const connected = players.filter((p) => p.connected && !p.isBot);
  if (connected.length <= 2) {
    const ids = connected.map((p) => p.id);
    const updated = players.map((p) => ({
      ...p,
      role: ids.includes(p.id) ? ('player' as const) : ('spectator' as const),
      queuePosition: ids.includes(p.id) ? 0 : 1,
    }));
    return { participants: ids, spectators: [], updatedPlayers: updated };
  }

  const ordered = [...connected].sort((a, b) => a.queuePosition - b.queuePosition || a.joinedAt - b.joinedAt);
  const currentFighters = ordered.filter((p) => p.role === 'player').slice(0, 2);
  const spectators = ordered.filter((p) => !currentFighters.some((f) => f.id === p.id));

  let staying = currentFighters.find((p) => p.id === winnerId) || currentFighters[0];
  let outgoing = currentFighters.find((p) => p.id === loserId && p.id !== staying.id) || currentFighters.find((p) => p.id !== staying.id);
  const nextChallenger = spectators.shift();

  const nextFighters: PlayerRosterEntry[] = [staying];
  if (nextChallenger) {
    nextFighters.push(nextChallenger);
  } else if (outgoing) {
    nextFighters.push(outgoing);
  }

  const nextQueue = [...spectators];
  if (outgoing && !nextFighters.some((f) => f.id === outgoing.id)) {
    nextQueue.push(outgoing);
  }

  const participants = nextFighters.map((p) => p.id);
  const specIds = nextQueue.map((p) => p.id);

  const updatedPlayers = players.map((p) => {
    const qIdx = specIds.indexOf(p.id);
    if (participants.includes(p.id)) {
      return { ...p, role: 'player' as const, queuePosition: 0 };
    }
    if (qIdx >= 0) {
      return { ...p, role: 'spectator' as const, queuePosition: qIdx + 1 };
    }
    return { ...p, role: 'spectator' as const, queuePosition: 99 };
  });

  return { participants, spectators: specIds, updatedPlayers };
}

export interface RoomManagerEvents {
  onLobbyChanged: (state: LobbyState) => void;
  onStatusChanged: (status: ConnectionStatus, detail?: string) => void;
  onError: (message: string) => void;
  onNotice: (text: string, kind: 'info' | 'warn' | 'disconnect') => void;
  onMatchStart: (payload: MatchStartPayload) => void;
  onRemoteInput: (playerId: string, seq: number, input: ControlInput) => void;
  onSnapshot: (tick: number, ackSeqs: Record<string, number>, state: unknown, events: GameEvent[]) => void;
  onRematch: (seed: number, participants?: string[], spectators?: string[]) => void;
  onReturnLobby: () => void;
  onPlayerDisconnectedMidMatch: (playerId: string, playerName: string) => void;
  onHostDisconnected: () => void;
}

export class RoomManager {
  private transport: NetworkTransport | null = null;
  private localId = '';
  private localName = 'PLAYER';
  private isHostFlag = false;
  private state: LobbyState;
  private events: RoomManagerEvents;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private lastSeen = new Map<string, number>();
  private transportFactory: (config: TransportConfig) => NetworkTransport;

  constructor(events: RoomManagerEvents, transportFactory: (config: TransportConfig) => NetworkTransport = createTransport) {
    this.events = events;
    this.transportFactory = transportFactory;
    this.localId = `p-${Math.random().toString(36).slice(2, 9)}`;
    this.state = {
      roomCode: '',
      hostId: '',
      mode: 'car-race',
      trackId: 'coastal',
      settings: { laps: 3, rounds: 3, fillWithBots: true, maxPlayers: 4 },
      phase: 'lobby',
      players: [],
      transport: 'peerjs',
    };
  }

  public getLocalId(): string {
    return this.localId;
  }

  public getState(): LobbyState {
    return this.state;
  }

  public isHost(): boolean {
    return this.isHostFlag;
  }

  public getConnectedHumanCount(): number {
    return this.state.players.filter((p) => p.connected && !p.isBot).length;
  }

  /**
   * Host Start Gate: strictly requires at least 2 connected human players in Friend Mode.
   */
  public canStartMatch(): boolean {
    return this.isHostFlag && this.getConnectedHumanCount() >= 2;
  }

  public getInviteUrl(): string {
    return buildInviteUrl(this.state.roomCode, this.state.transport, this.state.wsUrl);
  }

  public async createRoom(
    playerName: string,
    mode: GameModeId,
    config: TransportConfig,
    forcedCode?: string
  ): Promise<string> {
    this.leave();
    this.localName = (playerName || 'HOST').trim().slice(0, 16).toUpperCase();
    this.isHostFlag = true;
    const roomCode = (forcedCode || generateRoomCode(6)).toUpperCase();
    const transport = this.transportFactory(config);
    this.bindTransport(transport);
    this.transport = transport;

    this.state = {
      roomCode,
      hostId: this.localId,
      mode,
      trackId: defaultTrackForMode(mode),
      settings: { laps: 3, rounds: 3, fillWithBots: true, maxPlayers: 4 },
      phase: 'lobby',
      transport: config.kind,
      wsUrl: config.wsUrl,
      players: [
        {
          id: this.localId,
          name: this.localName,
          isHost: true,
          connected: true,
          ready: true,
          selectionId: defaultSelectionForMode(mode),
          colorIndex: 0,
          pingMs: 0,
          joinedAt: Date.now(),
          role: 'player',
          queuePosition: 0,
        },
      ],
    };

    await transport.createRoom(roomCode, this.localId);
    this.startHeartbeat();
    this.emitLobby();
    return roomCode;
  }

  public async joinRoom(roomCodeInput: string, playerName: string, config: TransportConfig): Promise<void> {
    this.leave();
    const roomCode = roomCodeInput.trim().toUpperCase();
    if (roomCode.length < 4) {
      throw new Error('Enter a valid 5–6 character room code.');
    }
    this.localName = (playerName || 'GUEST').trim().slice(0, 16).toUpperCase();
    this.isHostFlag = false;
    const transport = this.transportFactory(config);
    this.bindTransport(transport);
    this.transport = transport;

    this.state = {
      roomCode,
      hostId: '',
      mode: 'car-race',
      trackId: 'coastal',
      settings: { laps: 3, rounds: 3, fillWithBots: true, maxPlayers: 4 },
      phase: 'lobby',
      transport: config.kind,
      wsUrl: config.wsUrl,
      players: [],
    };

    await transport.joinRoom(roomCode, this.localId);
    this.startHeartbeat();
    const profile: PlayerProfile = {
      id: this.localId,
      name: this.localName,
      selectionId: defaultSelectionForMode(this.state.mode),
    };
    transport.broadcast({ type: 'hello', player: profile });
  }

  private bindTransport(transport: NetworkTransport): void {
    transport.setCallbacks({
      onMessage: (fromPeerId, msg) => this.handleMessage(fromPeerId, msg),
      onPeerConnected: (peerId) => {
        this.lastSeen.set(peerId, Date.now());
      },
      onPeerDisconnected: (peerId, wasHost) => {
        this.handlePeerDisconnected(peerId, wasHost);
      },
      onStatus: (status, detail) => this.events.onStatusChanged(status, detail),
      onError: (msg) => this.events.onError(msg),
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (!this.transport) return;
      const now = Date.now();
      if (this.isHostFlag) {
        this.transport.broadcast({ type: 'ping', ts: now });
      } else {
        this.transport.broadcast({ type: 'ping', ts: now });
      }
    }, 2000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private handleMessage(fromPeerId: string, msg: NetMessage): void {
    this.lastSeen.set(fromPeerId, Date.now());

    switch (msg.type) {
      case 'ping':
        this.transport?.send(fromPeerId, { type: 'pong', ts: msg.ts });
        break;
      case 'pong': {
        const rtt = Math.max(1, Math.min(999, Math.round(Date.now() - msg.ts)));
        if (this.isHostFlag) {
          const p = this.state.players.find((pl) => pl.id === fromPeerId);
          if (p && Math.abs(p.pingMs - rtt) >= 4) {
            p.pingMs = rtt;
            this.broadcastLobby();
          }
        } else {
          const me = this.state.players.find((pl) => pl.id === this.localId);
          if (me) {
            me.pingMs = rtt;
            this.events.onLobbyChanged({ ...this.state, players: this.state.players.map((p) => ({ ...p })) });
          }
        }
        break;
      }
      case 'hello': {
        if (!this.isHostFlag) return;
        const existing = this.state.players.find((p) => p.id === fromPeerId);
        if (existing) {
          existing.connected = true;
          existing.name = msg.player.name.slice(0, 16).toUpperCase();
        } else {
          const activeCount = this.state.players.filter((p) => p.role === 'player' && p.connected).length;
          const isUfcFull = this.state.mode === 'ufc-fight' && activeCount >= 2;
          const nextQueue = this.state.players.filter((p) => p.role === 'spectator').length + 1;
          this.state.players.push({
            id: fromPeerId,
            name: msg.player.name.slice(0, 16).toUpperCase(),
            isHost: false,
            connected: true,
            ready: false,
            selectionId: defaultSelectionForMode(this.state.mode),
            colorIndex: this.state.players.length,
            pingMs: 0,
            joinedAt: Date.now(),
            role: isUfcFull ? 'spectator' : 'player',
            queuePosition: isUfcFull ? nextQueue : 0,
          });
        }
        this.events.onNotice(`${msg.player.name.toUpperCase()} joined the room`, 'info');
        this.broadcastLobby();
        break;
      }
      case 'lobby_state': {
        if (!this.isHostFlag) {
          this.state = msg.state;
          this.emitLobby();
        }
        break;
      }
      case 'player_update': {
        if (!this.isHostFlag) return;
        const p = this.state.players.find((pl) => pl.id === fromPeerId);
        if (!p) return;
        if (typeof msg.ready === 'boolean') p.ready = msg.ready;
        if (typeof msg.selectionId === 'string') p.selectionId = msg.selectionId;
        if (typeof msg.name === 'string') p.name = msg.name.slice(0, 16).toUpperCase();
        this.broadcastLobby();
        break;
      }
      case 'match_start': {
        if (!this.isHostFlag) {
          this.state.phase = 'playing';
          this.state.mode = msg.payload.mode;
          this.state.trackId = msg.payload.trackId;
          this.state.settings = msg.payload.settings;
          this.state.players = msg.payload.roster;
          this.emitLobby();
          this.events.onMatchStart(msg.payload);
        }
        break;
      }
      case 'input': {
        if (this.isHostFlag) {
          this.events.onRemoteInput(fromPeerId, msg.seq, msg.input);
        }
        break;
      }
      case 'snapshot': {
        if (!this.isHostFlag) {
          this.events.onSnapshot(msg.tick, msg.ackSeqs, msg.state, msg.events);
        }
        break;
      }
      case 'rematch': {
        if (!this.isHostFlag) {
          if (msg.roster) this.state.players = msg.roster;
          this.state.phase = 'playing';
          this.emitLobby();
          this.events.onRematch(msg.seed, msg.participants, msg.spectators);
        }
        break;
      }
      case 'return_lobby': {
        if (!this.isHostFlag) {
          this.state.phase = 'lobby';
          this.emitLobby();
          this.events.onReturnLobby();
        }
        break;
      }
      case 'peer_notice': {
        this.events.onNotice(msg.text, msg.kind);
        break;
      }
    }
  }

  private handlePeerDisconnected(peerId: string, wasHost: boolean): void {
    if (wasHost && !this.isHostFlag) {
      this.events.onNotice('Host disconnected from the room.', 'disconnect');
      this.events.onHostDisconnected();
      return;
    }

    if (this.isHostFlag) {
      const player = this.state.players.find((p) => p.id === peerId);
      if (!player) return;
      player.connected = false;
      player.ready = false;
      const text = `${player.name} disconnected${this.state.phase === 'playing' ? ' — bot taking over' : ''}`;
      this.events.onNotice(text, 'disconnect');
      this.transport?.broadcast({ type: 'peer_notice', text, kind: 'disconnect' });
      if (this.state.phase === 'playing') {
        this.events.onPlayerDisconnectedMidMatch(peerId, player.name);
      }
      this.broadcastLobby();
    }
  }

  // ==================== HOST & PLAYER ACTIONS ====================

  public setMode(mode: GameModeId): void {
    if (!this.isHostFlag) return;
    this.state.mode = mode;
    this.state.trackId = defaultTrackForMode(mode);
    const defaultSel = defaultSelectionForMode(mode);
    let activeAssigned = 0;
    this.state.players = this.state.players.map((p, idx) => {
      let role: 'player' | 'spectator' = 'player';
      let queuePosition = 0;
      if (mode === 'ufc-fight' && p.connected) {
        if (activeAssigned < 2) {
          role = 'player';
          activeAssigned++;
        } else {
          role = 'spectator';
          queuePosition = idx - 1;
        }
      }
      return { ...p, selectionId: defaultSel, role, queuePosition };
    });
    this.broadcastLobby();
  }

  public setTrack(trackId: string): void {
    if (!this.isHostFlag) return;
    this.state.trackId = trackId;
    this.broadcastLobby();
  }

  public updateSettings(partial: Partial<RoomSettings>): void {
    if (!this.isHostFlag) return;
    this.state.settings = { ...this.state.settings, ...partial };
    this.broadcastLobby();
  }

  public setLocalSelection(selectionId: string): void {
    const me = this.state.players.find((p) => p.id === this.localId);
    if (me) me.selectionId = selectionId;
    if (this.isHostFlag) {
      this.broadcastLobby();
    } else {
      this.transport?.broadcast({ type: 'player_update', selectionId });
      this.emitLobby();
    }
  }

  public toggleLocalReady(): void {
    const me = this.state.players.find((p) => p.id === this.localId);
    const nextReady = me ? !me.ready : true;
    if (me) me.ready = nextReady;
    if (this.isHostFlag) {
      this.broadcastLobby();
    } else {
      this.transport?.broadcast({ type: 'player_update', ready: nextReady });
      this.emitLobby();
    }
  }

  public startMatch(seed = Math.floor(Math.random() * 999999)): boolean {
    if (!this.canStartMatch()) return false;
    const connected = this.state.players.filter((p) => p.connected && !p.isBot);
    let participants: string[];
    let spectators: string[];
    if (this.state.mode === 'ufc-fight') {
      const fighters = connected.filter((p) => p.role === 'player').slice(0, 2);
      if (fighters.length < 2) {
        participants = connected.slice(0, 2).map((p) => p.id);
      } else {
        participants = fighters.map((p) => p.id);
      }
      spectators = connected.filter((p) => !participants.includes(p.id)).map((p) => p.id);
    } else {
      participants = connected.map((p) => p.id);
      spectators = [];
    }

    // Sync roles cleanly
    this.state.players = this.state.players.map((p) => {
      const qIdx = spectators.indexOf(p.id);
      return {
        ...p,
        role: participants.includes(p.id) ? 'player' : 'spectator',
        queuePosition: qIdx >= 0 ? qIdx + 1 : 0,
      };
    });
    this.state.phase = 'playing';

    const payload: MatchStartPayload = {
      mode: this.state.mode,
      trackId: this.state.trackId,
      seed,
      participants,
      spectators,
      settings: { ...this.state.settings },
      roster: this.state.players.map((p) => ({ ...p })),
    };

    this.transport?.broadcast({ type: 'match_start', payload });
    this.emitLobby();
    this.events.onMatchStart(payload);
    return true;
  }

  public sendLocalInput(seq: number, input: ControlInput): void {
    if (!this.isHostFlag) {
      this.transport?.broadcast({ type: 'input', seq, input, clientTime: Date.now() });
    }
  }

  public broadcastSnapshot(
    tick: number,
    ackSeqs: Record<string, number>,
    state: unknown,
    events: GameEvent[]
  ): void {
    if (this.isHostFlag) {
      this.transport?.broadcast({ type: 'snapshot', tick, ackSeqs, state, events });
    }
  }

  public triggerRematch(lastResult?: MatchSummary | null): void {
    if (!this.isHostFlag) return;
    const seed = Math.floor(Math.random() * 999999);
    let participants: string[] | undefined;
    let spectators: string[] | undefined;

    if (this.state.mode === 'ufc-fight') {
      const rotated = computeUfcRotation(
        this.state.players,
        lastResult?.winnerId ?? null,
        lastResult?.loserId ?? null
      );
      participants = rotated.participants;
      spectators = rotated.spectators;
      this.state.players = rotated.updatedPlayers;
    } else {
      const connected = this.state.players.filter((p) => p.connected && !p.isBot);
      participants = connected.map((p) => p.id);
      spectators = [];
    }

    this.state.phase = 'playing';
    this.transport?.broadcast({
      type: 'rematch',
      seed,
      participants,
      spectators,
      roster: this.state.players.map((p) => ({ ...p })),
    });
    this.emitLobby();
    this.events.onRematch(seed, participants, spectators);
  }

  public returnToLobby(): void {
    if (!this.isHostFlag) return;
    this.state.phase = 'lobby';
    this.state.players = this.state.players.map((p) => ({ ...p, ready: p.isHost }));
    this.transport?.broadcast({ type: 'return_lobby' });
    this.broadcastLobby();
    this.events.onReturnLobby();
  }

  public leave(): void {
    this.stopHeartbeat();
    if (this.transport) {
      this.transport.disconnect();
      this.transport = null;
    }
    this.lastSeen.clear();
    this.isHostFlag = false;
    this.state.roomCode = '';
    this.state.players = [];
    this.state.phase = 'lobby';
  }

  private broadcastLobby(): void {
    this.transport?.broadcast({ type: 'lobby_state', state: this.state });
    this.emitLobby();
  }

  private emitLobby(): void {
    this.events.onLobbyChanged({
      ...this.state,
      players: this.state.players.map((p) => ({ ...p })),
    });
  }
}
