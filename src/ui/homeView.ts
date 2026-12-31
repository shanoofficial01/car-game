import { GAME_MODES } from '../games/registry';
import type { GameModeId, TransportKind } from '../types/shared';

export interface HomeViewCallbacks {
  onNameChange: (name: string) => void;
  onStartSolo: (mode: GameModeId) => void;
  onCreateRoom: (mode: GameModeId, transport: TransportKind, wsUrl: string) => void;
  onJoinRoom: (code: string, transport: TransportKind, wsUrl: string) => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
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
    return `<svg viewBox="0 0 220 90" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="carPaint" x1="0" y1="20" x2="0" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#e11d48"/>
          <stop offset="45%" stop-color="#b91c1c"/>
          <stop offset="100%" stop-color="#5c0b16"/>
        </linearGradient>
        <linearGradient id="carGlass" x1="65" y1="22" x2="145" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#334155"/>
          <stop offset="50%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
      </defs>
      <ellipse cx="110" cy="73" rx="84" ry="8" fill="rgba(0,0,0,0.62)"/>
      <path d="M22 57 L34 38 L76 26 L128 24 L164 38 L194 46 L196 62 L18 62 Z" fill="url(#carPaint)" stroke="#0f172a" stroke-width="2"/>
      <path d="M68 39 L84 28 L128 28 L152 40 Z" fill="url(#carGlass)"/>
      <path d="M90 29 L82 39" stroke="rgba(255,255,255,0.35)" stroke-width="2.5"/>
      <rect x="20" y="34" width="12" height="19" rx="2" fill="#111827"/>
      <rect x="16" y="32" width="20" height="4" rx="1" fill="#b91c1c"/>
      <rect x="184" y="47" width="11" height="5" rx="1" fill="#fef3c7"/>
      <circle cx="58" cy="63" r="14" fill="#0d1117" stroke="#64748b" stroke-width="3"/>
      <circle cx="58" cy="63" r="7" fill="#334155"/>
      <circle cx="156" cy="63" r="14" fill="#0d1117" stroke="#64748b" stroke-width="3"/>
      <circle cx="156" cy="63" r="7" fill="#334155"/>
      <path d="M40 48 L178 48" stroke="rgba(255,255,255,0.2)" stroke-width="1.4"/>
    </svg>`;
  }
  if (id === 'jet-race') {
    return `<svg viewBox="0 0 220 90" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="jetBody" x1="40" y1="15" x2="190" y2="75" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#94a3b8"/>
          <stop offset="50%" stop-color="#475569"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
        <linearGradient id="canopyGold" x1="115" y1="36" x2="155" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#fde68a"/>
          <stop offset="55%" stop-color="#b45309"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
        <linearGradient id="burner" x1="6" y1="45" x2="54" y2="45" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="rgba(56,189,248,0)"/>
          <stop offset="65%" stop-color="#38bdf8"/>
          <stop offset="100%" stop-color="#ffffff"/>
        </linearGradient>
      </defs>
      <polygon points="8,45 56,39 56,51" fill="url(#burner)"/>
      <polygon points="204,45 126,33 92,9 74,14 90,34 52,25 46,35 50,55 46,65 52,65 90,56 74,76 92,81 126,57" fill="url(#jetBody)" stroke="#0f172a" stroke-width="2"/>
      <ellipse cx="136" cy="45" rx="22" ry="7" fill="url(#canopyGold)" stroke="#0f172a" stroke-width="1.4"/>
      <line x1="88" y1="22" x2="88" y2="68" stroke="#d97706" stroke-width="3.5"/>
      <circle cx="88" cy="14" r="2.2" fill="#ef4444"/>
      <circle cx="88" cy="76" r="2.2" fill="#10b981"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 220 90" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="spot" cx="50%" cy="20%" r="70%">
        <stop offset="0%" stop-color="rgba(255,240,200,0.45)"/>
        <stop offset="100%" stop-color="rgba(0,0,0,0)"/>
      </radialGradient>
    </defs>
    <rect x="0" y="0" width="220" height="90" fill="url(#spot)"/>
    <ellipse cx="110" cy="80" rx="76" ry="7" fill="rgba(0,0,0,0.55)"/>
    <path d="M58 76 L62 48 L88 48 L92 76" fill="#1e293b"/>
    <path d="M54 30 C64 20 84 20 94 34 L90 50 L58 50 Z" fill="#7c4d30" stroke="#0f172a" stroke-width="1.5"/>
    <circle cx="74" cy="20" r="10" fill="#7c4d30" stroke="#0f172a" stroke-width="1.4"/>
    <circle cx="96" cy="34" r="10" fill="#b91c1c" stroke="#0f172a" stroke-width="1.5"/>
    <path d="M128 76 L132 46 L158 46 L162 76" fill="#e2e8f0"/>
    <path d="M126 28 C136 18 156 18 164 32 L160 48 L128 48 Z" fill="#996543" stroke="#0f172a" stroke-width="1.5"/>
    <circle cx="144" cy="18" r="10" fill="#996543" stroke="#0f172a" stroke-width="1.4"/>
    <circle cx="122" cy="30" r="10" fill="#1d4ed8" stroke="#0f172a" stroke-width="1.5"/>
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
            <p class="brand-sub">Multiplayer Motorsport &amp; Combat Suite</p>
          </div>
        </div>
        <div class="topbar-controls">
          <button id="home-settings-btn" class="btn btn-ghost btn-sm" type="button">⚙ Settings</button>
          <button id="home-mute-btn" class="btn btn-ghost btn-sm" type="button">
            ${state.muted ? 'SFX: OFF' : 'SFX: ON'}
          </button>
        </div>
      </header>

      <section class="hero-banner">
        <div class="hero-copy">
          <span class="hero-kicker">P2P Friend Mode · Mobile Ready</span>
          <h2 class="hero-title">Race, Dogfight &amp; Step Into the Cage</h2>
          <p class="hero-desc">
            Create a private room, share a 6-character code or invite link, and jump straight into
            realistic circuit racing, tactical fighter-jet combat, or heavyweight boxing/MMA with
            kicks, dives, and 1-2 combos.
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
          <div style="display:flex; gap:6px; flex-wrap:wrap; font-size:0.75rem; color:var(--text-muted);">
            <span class="tag-chip">WASD / TOUCH</span>
            <span class="tag-chip">J/K/L + U/I/O</span>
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

  container.querySelector('#home-settings-btn')?.addEventListener('click', () => cb.onOpenSettings());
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
