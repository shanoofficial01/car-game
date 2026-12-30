import type { TransportKind } from '../types/shared';
import type { NetMessage } from './protocol';
import type { NetworkTransport, TransportCallbacks } from './transport';

interface ChannelEnvelope {
  kind: 'join_req' | 'join_ack' | 'peer_leave' | 'msg';
  from: string;
  to?: string;
  isHost?: boolean;
  payload?: NetMessage;
}

/**
 * Same-browser multi-tab transport using BroadcastChannel.
 * Lets players test Friend Mode locally across two browser tabs without internet.
 */
export class LocalChannelTransport implements NetworkTransport {
  private channel: BroadcastChannel | null = null;
  private peerId = '';
  private hostMode = false;
  private hostPeerId = '';
  private callbacks: TransportCallbacks = {
    onMessage: () => {},
    onPeerConnected: () => {},
    onPeerDisconnected: () => {},
    onStatus: () => {},
    onError: () => {},
  };

  public getKind(): TransportKind {
    return 'local-tab';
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

  private openChannel(roomCode: string): BroadcastChannel {
    if (typeof BroadcastChannel === 'undefined') {
      throw new Error('BroadcastChannel is not supported in this browser.');
    }
    return new BroadcastChannel(`turbo-arcade-room-${roomCode.toUpperCase()}`);
  }

  public async createRoom(roomCode: string, localPeerId: string): Promise<void> {
    this.disconnect();
    this.hostMode = true;
    this.peerId = localPeerId;
    this.hostPeerId = localPeerId;
    const ch = this.openChannel(roomCode);
    this.channel = ch;

    ch.onmessage = (ev) => {
      const env = ev.data as ChannelEnvelope | undefined;
      if (!env || env.from === this.peerId) return;
      if (env.to && env.to !== this.peerId) return;

      if (env.kind === 'join_req') {
        ch.postMessage({
          kind: 'join_ack',
          from: this.peerId,
          to: env.from,
          isHost: true,
        } satisfies ChannelEnvelope);
        this.callbacks.onPeerConnected(env.from);
      } else if (env.kind === 'peer_leave') {
        this.callbacks.onPeerDisconnected(env.from, false);
      } else if (env.kind === 'msg' && env.payload) {
        this.callbacks.onMessage(env.from, env.payload);
      }
    };

    this.callbacks.onStatus('connected', 'Local Tab room live');
  }

  public joinRoom(roomCode: string, localPeerId: string): Promise<void> {
    this.disconnect();
    this.hostMode = false;
    this.peerId = localPeerId;
    const ch = this.openChannel(roomCode);
    this.channel = ch;
    this.callbacks.onStatus('connecting', `Looking for room ${roomCode} in browser tabs…`);

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          const msg = `No open tab hosting room ${roomCode} found.`;
          this.callbacks.onStatus('error', msg);
          this.disconnect();
          reject(new Error(msg));
        }
      }, 4500);

      ch.onmessage = (ev) => {
        const env = ev.data as ChannelEnvelope | undefined;
        if (!env || env.from === this.peerId) return;
        if (env.to && env.to !== this.peerId) return;

        if (env.kind === 'join_ack' && !settled) {
          settled = true;
          clearTimeout(timer);
          this.hostPeerId = env.from;
          this.callbacks.onStatus('connected', 'Connected to host tab');
          this.callbacks.onPeerConnected(env.from);
          resolve();
        } else if (env.kind === 'peer_leave') {
          this.callbacks.onPeerDisconnected(env.from, Boolean(env.isHost));
        } else if (env.kind === 'msg' && env.payload) {
          this.callbacks.onMessage(env.from, env.payload);
        }
      };

      ch.postMessage({
        kind: 'join_req',
        from: this.peerId,
      } satisfies ChannelEnvelope);
    });
  }

  public send(toPeerId: string, msg: NetMessage): void {
    if (!this.channel) return;
    this.channel.postMessage({
      kind: 'msg',
      from: this.peerId,
      to: toPeerId,
      payload: msg,
    } satisfies ChannelEnvelope);
  }

  public broadcast(msg: NetMessage): void {
    if (!this.channel) return;
    this.channel.postMessage({
      kind: 'msg',
      from: this.peerId,
      to: !this.hostMode && this.hostPeerId ? this.hostPeerId : undefined,
      payload: msg,
    } satisfies ChannelEnvelope);
  }

  public disconnect(): void {
    if (this.channel) {
      try {
        this.channel.postMessage({
          kind: 'peer_leave',
          from: this.peerId,
          isHost: this.hostMode,
        } satisfies ChannelEnvelope);
        this.channel.close();
      } catch {
        // ignore
      }
      this.channel = null;
    }
  }
}
