import type { ConnectionStatus, TransportKind } from '../types/shared';
import type { NetMessage } from './protocol';

export interface TransportConfig {
  kind: TransportKind;
  wsUrl?: string;
  peerHost?: string;
  peerPort?: number;
  peerPath?: string;
}

export interface TransportCallbacks {
  onMessage: (fromPeerId: string, msg: NetMessage) => void;
  onPeerConnected: (peerId: string) => void;
  onPeerDisconnected: (peerId: string, isHost: boolean) => void;
  onStatus: (status: ConnectionStatus, detail?: string) => void;
  onError: (message: string) => void;
}

export interface NetworkTransport {
  getKind(): TransportKind;
  getPeerId(): string;
  isHost(): boolean;
  createRoom(roomCode: string, localPeerId: string): Promise<void>;
  joinRoom(roomCode: string, localPeerId: string): Promise<void>;
  send(toPeerId: string, msg: NetMessage): void;
  broadcast(msg: NetMessage): void;
  disconnect(): void;
  setCallbacks(callbacks: TransportCallbacks): void;
}
