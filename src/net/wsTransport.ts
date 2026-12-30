import type { TransportKind } from '../types/shared';
import type { NetMessage } from './protocol';
import type { NetworkTransport, TransportCallbacks, TransportConfig } from './transport';

export class WebSocketTransport implements NetworkTransport {
  private ws: WebSocket | null = null;
  private peerId = '';
  private hostMode = false;
  private hostId = '';
  private roomCode = '';
  private wsUrl: string;
  private callbacks: TransportCallbacks = {
    onMessage: () => {},
    onPeerConnected: () => {},
    onPeerDisconnected: () => {},
    onStatus: () => {},
    onError: () => {},
  };

  constructor(config: TransportConfig) {
    this.wsUrl = config.wsUrl || 'ws://localhost:8787';
  }

  public getKind(): TransportKind {
    return 'websocket';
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

  private openSocket(roomCode: string, localPeerId: string, isHost: boolean): Promise<void> {
    this.disconnect();
    this.roomCode = roomCode.toUpperCase();
    this.peerId = localPeerId;
    this.hostMode = isHost;
    this.callbacks.onStatus('connecting', `Connecting to ${this.wsUrl}…`);

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          const msg = `Timed out connecting to relay ${this.wsUrl}`;
          this.callbacks.onStatus('error', msg);
          this.disconnect();
          reject(new Error(msg));
        }
      }, 10000);

      let ws: WebSocket;
      try {
        ws = new WebSocket(this.wsUrl);
      } catch (err) {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error('Invalid WebSocket URL'));
        return;
      }
      this.ws = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: isHost ? 'create' : 'join',
            roomCode: this.roomCode,
            peerId: this.peerId,
          })
        );
      };

      ws.onmessage = (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (data.type === 'created') {
          this.callbacks.onStatus('connected', 'Relay room ready');
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve();
          }
          return;
        }
        if (data.type === 'joined') {
          this.hostId = String(data.hostId || '');
          this.callbacks.onStatus('connected', 'Connected via relay');
          this.callbacks.onPeerConnected(this.hostId);
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve();
          }
          return;
        }
        if (data.type === 'peer_joined') {
          this.callbacks.onPeerConnected(String(data.peerId));
          return;
        }
        if (data.type === 'peer_left') {
          this.callbacks.onPeerDisconnected(String(data.peerId), Boolean(data.isHost));
          return;
        }
        if (data.type === 'relay' && data.payload && typeof data.payload === 'object') {
          this.callbacks.onMessage(String(data.from), data.payload as NetMessage);
          return;
        }
        if (data.type === 'error') {
          const msg = String(data.message || 'Relay server error');
          this.callbacks.onError(msg);
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            this.callbacks.onStatus('error', msg);
            reject(new Error(msg));
          }
        }
      };

      ws.onerror = () => {
        const msg = `Could not reach WebSocket relay at ${this.wsUrl}`;
        this.callbacks.onError(msg);
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.callbacks.onStatus('error', msg);
          reject(new Error(msg));
        }
      };

      ws.onclose = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('Relay connection closed'));
        } else if (this.ws === ws) {
          this.callbacks.onStatus('disconnected', 'Disconnected from relay');
        }
      };
    });
  }

  public createRoom(roomCode: string, localPeerId: string): Promise<void> {
    return this.openSocket(roomCode, localPeerId, true);
  }

  public joinRoom(roomCode: string, localPeerId: string): Promise<void> {
    return this.openSocket(roomCode, localPeerId, false);
  }

  public send(toPeerId: string, msg: NetMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'relay', to: toPeerId, payload: msg }));
    }
  }

  public broadcast(msg: NetMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const target = !this.hostMode && this.hostId ? this.hostId : undefined;
      this.ws.send(JSON.stringify({ type: 'relay', to: target, payload: msg }));
    }
  }

  public disconnect(): void {
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'leave' }));
        }
        ws.close();
      } catch {
        // ignore
      }
    }
  }
}
