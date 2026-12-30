import { Peer, type DataConnection } from 'peerjs';
import type { TransportKind } from '../types/shared';
import type { NetMessage } from './protocol';
import type { NetworkTransport, TransportCallbacks, TransportConfig } from './transport';

const PEER_PREFIX = 'turbo-arcade-v1-';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

function hostPeerIdForRoom(roomCode: string): string {
  return `${PEER_PREFIX}${roomCode.toUpperCase()}`;
}

export class PeerJSTransport implements NetworkTransport {
  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  private peerId = '';
  private hostMode = false;
  private hostConnId = '';
  private config: TransportConfig;
  private callbacks: TransportCallbacks = {
    onMessage: () => {},
    onPeerConnected: () => {},
    onPeerDisconnected: () => {},
    onStatus: () => {},
    onError: () => {},
  };

  constructor(config: TransportConfig) {
    this.config = config;
  }

  public getKind(): TransportKind {
    return 'peerjs';
  }

  public getPeerId(): string {
    return this.peerId;
  }

  public isHost(): boolean {
    return this.hostMode;
  }

  public setCallbacks(callbacks: TransportCallbacks): void {
    this.callbacks = callbacks;
  }

  private buildPeerOptions() {
    const base: Record<string, unknown> = {
      config: { iceServers: ICE_SERVERS },
      debug: 0,
    };
    if (this.config.peerHost) {
      base.host = this.config.peerHost;
      if (this.config.peerPort) base.port = this.config.peerPort;
      base.path = this.config.peerPath || '/';
    }
    return base;
  }

  private attachConnection(conn: DataConnection, remoteIsHost: boolean): void {
    const remoteId = conn.peer;

    conn.on('open', () => {
      this.connections.set(remoteId, conn);
      if (remoteIsHost) {
        this.hostConnId = remoteId;
        this.callbacks.onStatus('connected', 'Connected to host');
      }
      this.callbacks.onPeerConnected(remoteId);
    });

    conn.on('data', (data) => {
      if (data && typeof data === 'object' && 'type' in (data as Record<string, unknown>)) {
        this.callbacks.onMessage(remoteId, data as NetMessage);
      }
    });

    conn.on('close', () => {
      if (this.connections.has(remoteId)) {
        this.connections.delete(remoteId);
        this.callbacks.onPeerDisconnected(remoteId, remoteIsHost);
      }
    });

    conn.on('error', () => {
      if (this.connections.has(remoteId)) {
        this.connections.delete(remoteId);
        this.callbacks.onPeerDisconnected(remoteId, remoteIsHost);
      }
    });
  }

  public createRoom(roomCode: string, _localPeerId: string): Promise<void> {
    this.disconnect();
    this.hostMode = true;
    const targetId = hostPeerIdForRoom(roomCode);
    this.peerId = targetId;
    this.callbacks.onStatus('connecting', 'Opening WebRTC room…');

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          const msg = 'Timed out connecting to PeerJS signaling server.';
          this.callbacks.onStatus('error', msg);
          reject(new Error(msg));
        }
      }, 12000);

      const peer = new Peer(targetId, this.buildPeerOptions());
      this.peer = peer;

      peer.on('open', (id) => {
        this.peerId = id;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.callbacks.onStatus('connected', 'Room live');
          resolve();
        }
      });

      peer.on('connection', (conn) => {
        this.attachConnection(conn, false);
      });

      peer.on('error', (err) => {
        const msg = err.type === 'unavailable-id'
          ? `Room code ${roomCode} is already in use. Try creating another room.`
          : `WebRTC error: ${err.message || err.type}`;
        this.callbacks.onError(msg);
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.callbacks.onStatus('error', msg);
          reject(new Error(msg));
        }
      });

      peer.on('disconnected', () => {
        this.callbacks.onStatus('reconnecting', 'Signaling disconnected…');
      });
    });
  }

  public joinRoom(roomCode: string, localPeerId: string): Promise<void> {
    this.disconnect();
    this.hostMode = false;
    this.peerId = `${PEER_PREFIX}g-${localPeerId}`;
    const hostId = hostPeerIdForRoom(roomCode);
    this.callbacks.onStatus('connecting', `Joining room ${roomCode}…`);

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          const msg = `Could not reach room ${roomCode}. Check the code or switch to WebSocket/Local Tab mode.`;
          this.callbacks.onStatus('error', msg);
          this.disconnect();
          reject(new Error(msg));
        }
      }, 12000);

      const peer = new Peer(this.peerId, this.buildPeerOptions());
      this.peer = peer;

      peer.on('open', (id) => {
        this.peerId = id;
        const conn = peer.connect(hostId, {
          reliable: true,
          serialization: 'json',
        });
        this.attachConnection(conn, true);

        conn.on('open', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve();
          }
        });

        conn.on('error', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            const msg = `Connection to room ${roomCode} failed.`;
            this.callbacks.onStatus('error', msg);
            reject(new Error(msg));
          }
        });
      });

      peer.on('error', (err) => {
        const msg =
          err.type === 'peer-unavailable'
            ? `Room ${roomCode} was not found. Make sure the host has the lobby open.`
            : `WebRTC error: ${err.message || err.type}`;
        this.callbacks.onError(msg);
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.callbacks.onStatus('error', msg);
          reject(new Error(msg));
        }
      });
    });
  }

  public send(toPeerId: string, msg: NetMessage): void {
    const conn = this.connections.get(toPeerId);
    if (conn && conn.open) {
      conn.send(msg);
    }
  }

  public broadcast(msg: NetMessage): void {
    if (!this.hostMode && this.hostConnId) {
      this.send(this.hostConnId, msg);
      return;
    }
    for (const [, conn] of this.connections) {
      if (conn.open) {
        conn.send(msg);
      }
    }
  }

  public disconnect(): void {
    for (const [, conn] of this.connections) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.connections.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.hostConnId = '';
  }
}
