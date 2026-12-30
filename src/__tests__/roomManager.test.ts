import { describe, expect, it, vi } from 'vitest';
import type { NetMessage } from '../net/protocol';
import {
  buildInviteUrl,
  computeUfcRotation,
  generateRoomCode,
  RoomManager,
} from '../net/roomManager';
import type { NetworkTransport, TransportCallbacks } from '../net/transport';
import type { PlayerRosterEntry } from '../types/shared';

class MockTransport implements NetworkTransport {
  public callbacks!: TransportCallbacks;
  public sent: Array<{ to?: string; msg: NetMessage }> = [];
  private peerId = '';
  private host = false;

  public getKind() {
    return 'local-tab' as const;
  }
  public getPeerId() {
    return this.peerId;
  }
  public isHost() {
    return this.host;
  }
  public setCallbacks(cb: TransportCallbacks) {
    this.callbacks = cb;
  }
  public async createRoom(_code: string, localPeerId: string) {
    this.peerId = localPeerId;
    this.host = true;
  }
  public async joinRoom(_code: string, localPeerId: string) {
    this.peerId = localPeerId;
    this.host = false;
  }
  public send(toPeerId: string, msg: NetMessage) {
    this.sent.push({ to: toPeerId, msg });
  }
  public broadcast(msg: NetMessage) {
    this.sent.push({ msg });
  }
  public disconnect() {}
}

describe('RoomManager & Friend Mode', () => {
  it('generates unambiguous 6-character alphanumeric room codes', () => {
    for (let i = 0; i < 20; i++) {
      const code = generateRoomCode(6);
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    }
  });

  it('builds shareable invite links preserving transport parameters', () => {
    const defaultUrl = buildInviteUrl('k7m9p2', 'peerjs', undefined, 'https://user.github.io/car-game/');
    expect(defaultUrl).toBe('https://user.github.io/car-game/?room=K7M9P2');

    const localUrl = buildInviteUrl('ab12cd', 'local-tab', undefined, 'http://localhost:5173/');
    expect(localUrl).toContain('room=AB12CD');
    expect(localUrl).toContain('transport=local-tab');

    const wsUrl = buildInviteUrl('xy98zt', 'websocket', 'wss://relay.example.com', 'https://app.example.com/');
    expect(wsUrl).toContain('transport=websocket');
    expect(wsUrl).toContain('ws=wss%3A%2F%2Frelay.example.com');
  });

  it('locks Start button until 2+ connected human players are in the room', async () => {
    let mock!: MockTransport;
    const onDisconnectMid = vi.fn();
    const room = new RoomManager(
      {
        onLobbyChanged: () => {},
        onStatusChanged: () => {},
        onError: () => {},
        onNotice: () => {},
        onMatchStart: () => {},
        onRemoteInput: () => {},
        onSnapshot: () => {},
        onRematch: () => {},
        onReturnLobby: () => {},
        onPlayerDisconnectedMidMatch: onDisconnectMid,
        onHostDisconnected: () => {},
      },
      () => {
        mock = new MockTransport();
        return mock;
      }
    );

    const code = await room.createRoom('HOST', 'car-race', { kind: 'local-tab' }, 'ABC234');
    expect(code).toBe('ABC234');
    expect(room.canStartMatch()).toBe(false);
    expect(room.startMatch()).toBe(false);

    // Guest joins
    mock.callbacks.onPeerConnected('guest-1');
    mock.callbacks.onMessage('guest-1', {
      type: 'hello',
      player: { id: 'guest-1', name: 'VIPER', selectionId: 'bmw' },
    });
    expect(room.getConnectedHumanCount()).toBe(2);
    expect(room.canStartMatch()).toBe(true);

    // Guest updates selection and ready state
    mock.callbacks.onMessage('guest-1', { type: 'player_update', selectionId: 'lambo', ready: true });
    const guest = room.getState().players.find((p) => p.id === 'guest-1');
    expect(guest?.selectionId).toBe('lambo');
    expect(guest?.ready).toBe(true);

    // Host starts match
    expect(room.startMatch(1234)).toBe(true);
    expect(room.getState().phase).toBe('playing');

    // Mid-match guest disconnect fires callback without destroying room
    mock.callbacks.onPeerDisconnected('guest-1', false);
    expect(onDisconnectMid).toHaveBeenCalledWith('guest-1', 'VIPER');
    expect(room.getState().roomCode).toBe('ABC234');
    expect(room.getState().players.find((p) => p.id === 'guest-1')?.connected).toBe(false);

    // Quick rematch keeps same room code
    room.triggerRematch(null);
    expect(room.getState().roomCode).toBe('ABC234');
    expect(room.getState().phase).toBe('playing');
    room.leave();
  });

  it('rotates winner + next spectator cleanly for 3-player UFC Fight rooms', () => {
    const players: PlayerRosterEntry[] = [
      { id: 'p1', name: 'A', isHost: true, connected: true, ready: true, selectionId: 'tyson', colorIndex: 0, pingMs: 0, joinedAt: 1, role: 'player', queuePosition: 0 },
      { id: 'p2', name: 'B', isHost: false, connected: true, ready: true, selectionId: 'ali', colorIndex: 1, pingMs: 10, joinedAt: 2, role: 'player', queuePosition: 0 },
      { id: 'p3', name: 'C', isHost: false, connected: true, ready: true, selectionId: 'tyson', colorIndex: 2, pingMs: 15, joinedAt: 3, role: 'spectator', queuePosition: 1 },
    ];
    // p2 beats p1 -> p2 stays, p3 enters, p1 moves to spectator queue #1
    const rot = computeUfcRotation(players, 'p2', 'p1');
    expect(rot.participants).toEqual(['p2', 'p3']);
    expect(rot.spectators).toEqual(['p1']);
    expect(rot.updatedPlayers.find((p) => p.id === 'p1')?.role).toBe('spectator');
    expect(rot.updatedPlayers.find((p) => p.id === 'p1')?.queuePosition).toBe(1);
    expect(rot.updatedPlayers.find((p) => p.id === 'p3')?.role).toBe('player');
  });
});
