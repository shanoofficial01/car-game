import { GAME_MODES } from '../games/registry';
import type { GameModeId, TransportKind } from '../types/shared';

export interface HomeViewCallbacks {
  onNameChange: (name: string) => void;
  onStartSolo: (mode: GameModeId) => void;
  onCreateRoom: (mode: GameModeId, transport: TransportKind, wsUrl: string) => void;
  onJoinRoom: (code: string, transport: TransportKind, wsUrl: string) => void;
  onToggleMute: () => void;
}

export interface HomeViewState {
  playerName: string;
  muted: boolean;
  prefillCode: string;
  transport: TransportKind;
  wsUrl: string;
  errorText: string;
  busyText: string;
}

function modeSvg(id: GameModeId): string {
  if (id === 'car-race') {
    return `<svg viewBox="0 0 180 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="92" cy="64" rx="64" ry="8" fill="rgba(0,0,0,0.45)"/>
      <path d="M22 50 L36 32 L68 25 L118 25 L146 36 L160 44 L158 55 L22 55 Z" fill="#ff5d2a" stroke="#111827" stroke-width="3"/>
      <path d="M58 29 L106 29 L126 39 L52 39 Z" fill="#0f172a"/>
      <rect x="18" y="34" width="12" height="14" rx="2" fill="#111827"/>
      <rect x="148" y="42" width="10" height="5" fill="#fff7b2"/>
      <rect x="6" y="46" width="16" height="4" rx="2" fill="#00e5ff"/>
      <circle cx="52" cy="56" r="11" fill="#0b0f18" stroke="#e2e8f0" stroke-width="3"/>
      <circle cx="132" cy="56" r="11" fill="#0b0f18" stroke="#e2e8f0" stroke-width="3"/>
    </svg>`;
  }
  if (id === 'jet-race') {
    return `<svg viewBox="0 0 180 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <polygon points="18,40 46,35 46,45" fill="#00e5ff"/>
      <polygon points="28,40 48,37 48,43" fill="#ffffff"/>
      <polygon points="164,40 96,29 70,8 56,12 68,31 44,24 44,56 68,49 56,68 70,72 96,51" fill="#00e5ff" stroke="#090d16" stroke-width="2.5"/>
      <ellipse cx="114" cy="40" rx="18" ry="6" fill="#0b1120"/>
      <circle cx="142" cy="20" r="12" stroke="#ffb703" stroke-width="2" stroke-dasharray="4 3"/>
      <circle cx="142" cy="20" r="3" fill="#ff3b6b"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 180 80" fill="none" xmlns="http://www.w3.org/2000/svg">
    <ellipse cx="90" cy="68" rx="66" ry="7" fill="rgba(0,0,0,0.45)"/>
    <circle cx="62" cy="42" r="24" fill="#ff3b6b" stroke="#0a0e17" stroke-width="3"/>
    <rect x="44" y="55" width="36" height="12" rx="4" fill="#111827"/>
    <circle cx="118" cy="36" r="24" fill="#ffb703" stroke="#0a0e17" stroke-width="3"/>
    <rect x="100" y="49" width="36" height="12" rx="4" fill="#f8fafc"/>
    <path d="M84 22 L92 34 L82 40 L94 56" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

export function renderHomeView(container: HTMLElement, state: HomeViewState, cb: HomeViewCallbacks): void {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  container.innerHTML = `
    <div class="screen-shell">
      <header class="topbar">
        <div class="brand-mark">
          <div class="brand-badge">TA</div>
          <div class="brand-text-wrap">
            <h1>TURBO ARCADE</h1>
            <p class="brand-sub">Real-Time Multiplayer Retro Suite</p>
          </div>
        </div>
        <div class="topbar-controls">
          <button id="home-mute-btn" class="btn btn-ghost btn-sm" type="button">
            ${state.muted ? 'SFX: OFF' : 'SFX: ON'}
          </button>
        </div>
      </header>

      <section class="hero-banner">
        <div class="hero-copy">
          <span class="hero-kicker">P2P Friend Mode · Zero Server Setup</span>
          <h2 class="hero-title">Race, Dogfight &amp; Throw Heavyweight Hands</h2>
          <p class="hero-desc">
            Create a private room, share a 6-character code or invite link, and jump straight into
            live drift racing, missile-lock jet battles, or retro boxing/MMA showdowns — or warm up
            solo against AI bots anytime.
          </p>
        </div>
        <div class="hero-identity">
          <div class="field-group">
            <label class="field-label" for="player-name-input">Your Callsign</label>
            <input
              id="player-name-input"
              class="text-input"
              type="text"
              maxlength="16"
              placeholder="e.g. NITRO"
              value="${esc(state.playerName)}"
            />
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; font-size:0.75rem; color:var(--text-muted);">
            <span class="tag-chip">WASD / ARROWS</span>
            <span class="tag-chip">J / K / L ACTIONS</span>
            <span class="tag-chip">SPACE BOOST</span>
          </div>
        </div>
      </section>

      <main class="home-grid">
        <section class="panel">
          <div class="section-heading">
            <h2>Select Game Mode</h2>
            <span>Play solo or host a room</span>
          </div>
          <div class="mode-cards">
            ${GAME_MODES.map(
              (m) => `
              <article class="mode-card">
                <div class="mode-art" data-mode="${m.id}">
                  ${modeSvg(m.id)}
                </div>
                <div class="mode-body">
                  <h3 class="mode-title">${m.title}</h3>
                  <p class="mode-desc">${m.subtitle}</p>
                  <div class="mode-tags">
                    ${m.tags.map((t) => `<span class="tag-chip">${t}</span>`).join('')}
                  </div>
                  <div class="mode-actions">
                    <button class="btn btn-primary btn-sm btn-block" data-host-mode="${m.id}" type="button">
                      Host Friend Room
                    </button>
                    <button class="btn btn-ghost btn-sm btn-block" data-solo-mode="${m.id}" type="button">
                      Solo Practice (AI)
                    </button>
                  </div>
                </div>
              </article>
            `
            ).join('')}
          </div>
        </section>

        <aside class="panel friend-panel">
          <div class="section-heading" style="margin-bottom:0;">
            <h2>Friend Mode</h2>
            <span>Join across networks</span>
          </div>

          ${state.errorText ? `<div class="status-banner" role="alert">${esc(state.errorText)}</div>` : ''}
          ${state.busyText ? `<div class="status-banner info">${esc(state.busyText)}</div>` : ''}

          <div class="field-group">
            <label class="field-label" for="create-mode-select">Quick Host Room</label>
            <div style="display:flex; gap:8px;">
              <select id="create-mode-select" class="select-input" style="flex:1;">
                ${GAME_MODES.map((m) => `<option value="${m.id}">${m.title}</option>`).join('')}
              </select>
              <button id="create-room-btn" class="btn btn-coral" type="button" ${state.busyText ? 'disabled' : ''}>
                Create
              </button>
            </div>
          </div>

          <div class="divider-line">Or join with code</div>

          <div class="field-group">
            <label class="field-label" for="join-code-input">Room Code</label>
            <div class="join-row">
              <input
                id="join-code-input"
                class="text-input code-input"
                type="text"
                maxlength="6"
                placeholder="K7M9P2"
                value="${esc(state.prefillCode)}"
              />
              <button id="join-room-btn" class="btn btn-cyan" type="button" ${state.busyText ? 'disabled' : ''}>
                Join
              </button>
            </div>
          </div>

          <details class="network-details" ${state.transport !== 'peerjs' ? 'open' : ''}>
            <summary>Network Transport (${state.transport === 'peerjs' ? 'WebRTC P2P' : state.transport === 'websocket' ? 'WS Relay' : 'Local Tabs'})</summary>
            <div class="network-fields">
              <div class="field-group">
                <label class="field-label" for="transport-select">Relay Layer</label>
                <select id="transport-select" class="select-input">
                  <option value="peerjs" ${state.transport === 'peerjs' ? 'selected' : ''}>PeerJS WebRTC P2P (Default — GitHub Pages)</option>
                  <option value="local-tab" ${state.transport === 'local-tab' ? 'selected' : ''}>Same-Browser Tabs (Instant Local Test)</option>
                  <option value="websocket" ${state.transport === 'websocket' ? 'selected' : ''}>Custom WebSocket Relay (relay/server.mjs)</option>
                </select>
              </div>
              <div class="field-group" id="ws-url-wrap" style="display:${state.transport === 'websocket' ? 'flex' : 'none'};">
                <label class="field-label" for="ws-url-input">WebSocket Relay URL</label>
                <input
                  id="ws-url-input"
                  class="text-input"
                  type="text"
                  placeholder="wss://your-relay.example.com"
                  value="${esc(state.wsUrl)}"
                />
              </div>
            </div>
          </details>
        </aside>
      </main>
    </div>
  `;

  const nameInput = container.querySelector('#player-name-input') as HTMLInputElement;
  const transportSelect = container.querySelector('#transport-select') as HTMLSelectElement;
  const wsUrlWrap = container.querySelector('#ws-url-wrap') as HTMLDivElement;
  const wsUrlInput = container.querySelector('#ws-url-input') as HTMLInputElement;
  const joinCodeInput = container.querySelector('#join-code-input') as HTMLInputElement;
  const createModeSelect = container.querySelector('#create-mode-select') as HTMLSelectElement;

  const getNet = () => ({
    transport: transportSelect.value as TransportKind,
    wsUrl: wsUrlInput.value.trim(),
  });

  nameInput.addEventListener('input', () => cb.onNameChange(nameInput.value));
  transportSelect.addEventListener('change', () => {
    wsUrlWrap.style.display = transportSelect.value === 'websocket' ? 'flex' : 'none';
  });

  container.querySelector('#home-mute-btn')?.addEventListener('click', () => cb.onToggleMute());

  container.querySelectorAll('[data-solo-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cb.onNameChange(nameInput.value);
      cb.onStartSolo(btn.getAttribute('data-solo-mode') as GameModeId);
    });
  });

  container.querySelectorAll('[data-host-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cb.onNameChange(nameInput.value);
      const { transport, wsUrl } = getNet();
      cb.onCreateRoom(btn.getAttribute('data-host-mode') as GameModeId, transport, wsUrl);
    });
  });

  container.querySelector('#create-room-btn')?.addEventListener('click', () => {
    cb.onNameChange(nameInput.value);
    const { transport, wsUrl } = getNet();
    cb.onCreateRoom(createModeSelect.value as GameModeId, transport, wsUrl);
  });

  const triggerJoin = () => {
    cb.onNameChange(nameInput.value);
    const { transport, wsUrl } = getNet();
    cb.onJoinRoom(joinCodeInput.value.trim().toUpperCase(), transport, wsUrl);
  };

  container.querySelector('#join-room-btn')?.addEventListener('click', triggerJoin);
  joinCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') triggerJoin();
  });
}
