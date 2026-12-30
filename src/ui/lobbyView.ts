import { GAME_MODES, getModeMeta } from '../games/registry';
import type { GameModeId, LobbyState, RoomSettings } from '../types/shared';

export interface LobbyViewCallbacks {
  onModeChange: (mode: GameModeId) => void;
  onTrackChange: (trackId: string) => void;
  onSettingsChange: (partial: Partial<RoomSettings>) => void;
  onSelectionChange: (selectionId: string) => void;
  onToggleReady: () => void;
  onStartMatch: () => void;
  onCopyCode: () => void;
  onCopyInvite: () => void;
  onLeaveRoom: () => void;
  onToggleMute: () => void;
}

export function renderLobbyView(
  container: HTMLElement,
  state: LobbyState,
  localPlayerId: string,
  isHost: boolean,
  canStart: boolean,
  muted: boolean,
  copyNotice: string,
  cb: LobbyViewCallbacks
): void {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const modeMeta = getModeMeta(state.mode);
  const me = state.players.find((p) => p.id === localPlayerId);
  const connectedHumans = state.players.filter((p) => p.connected && !p.isBot).length;
  const transportBadge =
    state.transport === 'peerjs' ? 'WebRTC P2P' : state.transport === 'websocket' ? 'WS Relay' : 'Local Tabs';

  container.innerHTML = `
    <div class="screen-shell">
      <header class="topbar">
        <div class="brand-mark">
          <div class="brand-badge">TA</div>
          <div class="brand-text-wrap">
            <h1>PRIVATE LOBBY</h1>
            <p class="brand-sub">${transportBadge} · ${modeMeta.title}</p>
          </div>
        </div>
        <div class="topbar-controls">
          <button id="lobby-mute-btn" class="btn btn-ghost btn-sm" type="button">
            ${muted ? 'SFX: OFF' : 'SFX: ON'}
          </button>
          <button id="lobby-leave-btn" class="btn btn-ghost btn-sm" type="button">Leave Room</button>
        </div>
      </header>

      <section class="panel room-hero-bar">
        <div class="room-code-block">
          <div class="room-code-pill">
            <span class="label">Room Code</span>
            <span id="lobby-room-code" class="code">${esc(state.roomCode)}</span>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="copy-code-btn" class="btn btn-cyan btn-sm" type="button">Copy Code</button>
            <button id="copy-invite-btn" class="btn btn-primary btn-sm" type="button">Copy Invite Link</button>
            ${copyNotice ? `<span class="badge ready" style="align-self:center;">${esc(copyNotice)}</span>` : ''}
          </div>
        </div>
        <div style="font-size:0.84rem; color:var(--text-muted);">
          ${isHost ? 'You are the Host. Pick mode & arena, then start when 2+ players join.' : 'Waiting for Host to launch the match…'}
        </div>
      </section>

      <div class="lobby-grid">
        <section class="panel">
          <div class="section-heading">
            <h2>Game Mode &amp; Arena</h2>
            <span>${isHost ? 'Host Controls' : 'Synced from Host'}</span>
          </div>

          <div class="mode-tabs">
            ${GAME_MODES.map(
              (m) => `
              <button
                class="mode-tab ${m.id === state.mode ? 'active' : ''}"
                data-mode-tab="${m.id}"
                type="button"
                ${!isHost ? 'disabled' : ''}
              >
                ${m.shortTitle}
              </button>
            `
            ).join('')}
          </div>

          <div class="field-label" style="margin-bottom:8px;">${modeMeta.trackLabel}</div>
          <div class="track-grid">
            ${modeMeta.tracks
              .map(
                (t) => `
              <button
                class="track-chip ${t.id === state.trackId ? 'active' : ''}"
                data-track-id="${t.id}"
                type="button"
                ${!isHost ? 'disabled' : ''}
              >
                <span class="t-top">
                  <span class="t-name">${t.name}</span>
                  <span class="t-badge">${t.badge}</span>
                </span>
                <span class="t-sub">${t.subtitle}</span>
              </button>
            `
              )
              .join('')}
          </div>

          <div class="settings-row">
            ${
              state.mode === 'ufc-fight'
                ? `
              <label>
                Rounds:
                <select id="setting-rounds" class="select-input" style="padding:5px 8px; font-size:0.82rem;" ${!isHost ? 'disabled' : ''}>
                  <option value="1" ${state.settings.rounds === 1 ? 'selected' : ''}>1 Round</option>
                  <option value="3" ${state.settings.rounds !== 1 ? 'selected' : ''}>3 Rounds</option>
                </select>
              </label>
              <span style="font-size:0.78rem; color:var(--text-dim);">3+ players auto-rotate winner stays on</span>
            `
                : `
              <label>
                Laps:
                <select id="setting-laps" class="select-input" style="padding:5px 8px; font-size:0.82rem;" ${!isHost ? 'disabled' : ''}>
                  <option value="2" ${state.settings.laps === 2 ? 'selected' : ''}>2 Laps</option>
                  <option value="3" ${state.settings.laps === 3 ? 'selected' : ''}>3 Laps</option>
                  <option value="5" ${state.settings.laps === 5 ? 'selected' : ''}>5 Laps</option>
                </select>
              </label>
              <label>
                <input id="setting-bots" type="checkbox" ${state.settings.fillWithBots ? 'checked' : ''} ${!isHost ? 'disabled' : ''} />
                Fill grid with AI bots
              </label>
            `
            }
          </div>

          <div class="field-label" style="margin-bottom:8px;">${modeMeta.rosterLabel}</div>
          <div class="selectable-grid">
            ${modeMeta.roster
              .map(
                (item) => `
              <button
                class="sel-card ${me?.selectionId === item.id ? 'active' : ''}"
                data-sel-id="${item.id}"
                type="button"
              >
                <div class="sel-card-head">
                  <span class="sel-name">${item.name}</span>
                  <span class="sel-swatch" style="background:${item.accentColor};"></span>
                </div>
                <span class="sel-tag">${item.tagline}</span>
                <div class="stat-list">
                  ${item.stats
                    .map(
                      (s) => `
                    <div class="stat-item">
                      <span>${s.label}</span>
                      <div class="stat-track">
                        <div class="stat-fill" style="width:${s.value}%; background:${item.accentColor};"></div>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              </button>
            `
              )
              .join('')}
          </div>
        </section>

        <aside class="panel">
          <div class="section-heading">
            <h2>Live Roster</h2>
            <span>${connectedHumans} Connected</span>
          </div>

          <div class="roster-list">
            ${state.players
              .map((p) => {
                const picked = modeMeta.roster.find((r) => r.id === p.selectionId)?.name || p.selectionId.toUpperCase();
                return `
                <div class="roster-row ${!p.connected ? 'offline' : ''}">
                  <div class="roster-left">
                    <span class="conn-dot ${!p.connected ? 'offline' : ''}"></span>
                    <div style="min-width:0;">
                      <div class="roster-name">${esc(p.name)}${p.id === localPlayerId ? ' (You)' : ''}</div>
                      <div class="roster-meta">${esc(picked)}${p.connected && !p.isHost && p.pingMs > 0 ? ` · ${p.pingMs}ms` : ''}</div>
                    </div>
                  </div>
                  <div class="roster-right">
                    ${p.isHost ? '<span class="badge host">HOST</span>' : ''}
                    ${state.mode === 'ufc-fight' && p.role === 'spectator' ? `<span class="badge spec">Q#${p.queuePosition}</span>` : ''}
                    ${
                      !p.connected
                        ? '<span class="badge offline">LEFT</span>'
                        : p.ready
                        ? '<span class="badge ready">READY</span>'
                        : '<span class="badge">WAIT</span>'
                    }
                  </div>
                </div>
              `;
              })
              .join('')}
          </div>

          <div class="lobby-actions">
            <button id="toggle-ready-btn" class="btn ${me?.ready ? 'btn-emerald' : 'btn-ghost'} btn-block" type="button">
              ${me?.ready ? 'Ready ✓ (Click to Unready)' : 'Mark Ready'}
            </button>

            ${
              isHost
                ? `
              <button id="start-match-btn" class="btn btn-primary btn-lg btn-block" type="button" ${canStart ? '' : 'disabled'}>
                ${canStart ? 'Start Match' : `Need 2+ Players (${connectedHumans}/2)`}
              </button>
              ${
                !canStart
                  ? '<div class="start-hint">Share the room code or invite link so at least 1 friend joins to unlock Start.</div>'
                  : ''
              }
            `
                : `<div class="start-hint" style="color:var(--text-muted);">Host can start once 2+ players are in the room.</div>`
            }
          </div>
        </aside>
      </div>
    </div>
  `;

  container.querySelector('#lobby-mute-btn')?.addEventListener('click', () => cb.onToggleMute());
  container.querySelector('#lobby-leave-btn')?.addEventListener('click', () => cb.onLeaveRoom());
  container.querySelector('#copy-code-btn')?.addEventListener('click', () => cb.onCopyCode());
  container.querySelector('#copy-invite-btn')?.addEventListener('click', () => cb.onCopyInvite());
  container.querySelector('#toggle-ready-btn')?.addEventListener('click', () => cb.onToggleReady());
  container.querySelector('#start-match-btn')?.addEventListener('click', () => cb.onStartMatch());

  container.querySelectorAll('[data-mode-tab]').forEach((b) => {
    b.addEventListener('click', () => cb.onModeChange(b.getAttribute('data-mode-tab') as GameModeId));
  });

  container.querySelectorAll('[data-track-id]').forEach((b) => {
    b.addEventListener('click', () => cb.onTrackChange(b.getAttribute('data-track-id') || ''));
  });

  container.querySelectorAll('[data-sel-id]').forEach((b) => {
    b.addEventListener('click', () => cb.onSelectionChange(b.getAttribute('data-sel-id') || ''));
  });

  container.querySelector('#setting-laps')?.addEventListener('change', (e) => {
    cb.onSettingsChange({ laps: Number((e.target as HTMLSelectElement).value) });
  });
  container.querySelector('#setting-rounds')?.addEventListener('change', (e) => {
    cb.onSettingsChange({ rounds: Number((e.target as HTMLSelectElement).value) });
  });
  container.querySelector('#setting-bots')?.addEventListener('change', (e) => {
    cb.onSettingsChange({ fillWithBots: (e.target as HTMLInputElement).checked });
  });
}
