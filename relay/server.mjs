import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8787);
const wss = new WebSocketServer({ port: PORT });

/** @type {Map<string, { hostId: string, peers: Map<string, import('ws').WebSocket> }>} */
const rooms = new Map();

function sendJson(ws, data) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(data));
  }
}

function removePeer(roomCode, peerId) {
  const room = rooms.get(roomCode);
  if (!room) return;
  room.peers.delete(peerId);

  if (peerId === room.hostId) {
    for (const [, client] of room.peers) {
      sendJson(client, { type: 'peer_left', peerId, isHost: true });
    }
    rooms.delete(roomCode);
    return;
  }

  for (const [, client] of room.peers) {
    sendJson(client, { type: 'peer_left', peerId, isHost: false });
  }
  if (room.peers.size === 0) {
    rooms.delete(roomCode);
  }
}

wss.on('connection', (ws) => {
  let currentRoom = null;
  let currentPeerId = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      sendJson(ws, { type: 'error', message: 'Invalid JSON payload' });
      return;
    }

    if (msg.type === 'create') {
      const code = String(msg.roomCode || '').trim().toUpperCase();
      const peerId = String(msg.peerId || '').trim();
      if (!code || !peerId) {
        sendJson(ws, { type: 'error', message: 'Missing roomCode or peerId' });
        return;
      }
      if (rooms.has(code)) {
        sendJson(ws, { type: 'error', message: `Room ${code} already exists` });
        return;
      }
      currentRoom = code;
      currentPeerId = peerId;
      const peers = new Map([[peerId, ws]]);
      rooms.set(code, { hostId: peerId, peers });
      sendJson(ws, { type: 'created', roomCode: code, peerId });
      return;
    }

    if (msg.type === 'join') {
      const code = String(msg.roomCode || '').trim().toUpperCase();
      const peerId = String(msg.peerId || '').trim();
      const room = rooms.get(code);
      if (!room) {
        sendJson(ws, { type: 'error', message: `Room ${code} not found` });
        return;
      }
      currentRoom = code;
      currentPeerId = peerId;
      room.peers.set(peerId, ws);
      const hostWs = room.peers.get(room.hostId);
      sendJson(ws, { type: 'joined', roomCode: code, peerId, hostId: room.hostId });
      sendJson(hostWs, { type: 'peer_joined', peerId });
      return;
    }

    if (msg.type === 'relay' && currentRoom && currentPeerId) {
      const room = rooms.get(currentRoom);
      if (!room) return;
      if (msg.to) {
        const target = room.peers.get(msg.to);
        sendJson(target, { type: 'relay', from: currentPeerId, payload: msg.payload });
      } else {
        for (const [id, client] of room.peers) {
          if (id !== currentPeerId) {
            sendJson(client, { type: 'relay', from: currentPeerId, payload: msg.payload });
          }
        }
      }
      return;
    }

    if (msg.type === 'leave' && currentRoom && currentPeerId) {
      removePeer(currentRoom, currentPeerId);
      currentRoom = null;
      currentPeerId = null;
    }
  });

  ws.on('close', () => {
    if (currentRoom && currentPeerId) {
      removePeer(currentRoom, currentPeerId);
    }
  });
});

function shutdown() {
  for (const [, room] of rooms) {
    for (const [, client] of room.peers) {
      client.close(1001, 'Server shutting down');
    }
  }
  rooms.clear();
  wss.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log(`TURBO ARCADE WebSocket relay listening on ws://localhost:${PORT}`);
