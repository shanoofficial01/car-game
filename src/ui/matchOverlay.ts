import { getModeMeta } from '../games/registry';
import type { GameModeId, MatchSummary } from '../types/shared';

export function buildMatchShellHtml(
  mode: GameModeId,
  trackLabel: string,
  muted: boolean,
  touchOn: boolean,
  crtOn: boolean,
  isSolo: boolean,
  camLabel: string,
  roomCode?: string
): string {
  const meta = getModeMeta(mode);
  const showCam = mode !== 'ufc-fight';
  return `
    <div class="match-shell">
      <canvas id="game-canvas-3d" style="display:${showCam ? 'block' : 'none'};"></canvas>
      <canvas id="game-canvas"></canvas>

      <div class="match-topbar">
        <div class="match-pill">
          <span style="color:${meta.accentColor};">●</span>
          <span>${meta.shortTitle}</span>
          <span class="match-sep" style="color:var(--text-dim);">/</span>
          <span id="hud-track-label" style="color:var(--text-muted);">${trackLabel}</span>
          ${!isSolo && roomCode ? `<span class="badge host" style="margin-left:4px;">${roomCode}</span>` : ''}
        </div>
        <div class="match-tools">
          ${showCam ? `<button id="match-cam-btn" class="tool-btn" type="button">CAM ${camLabel}</button>` : ''}
          <button id="match-settings-btn" class="tool-btn" type="button" aria-label="Settings">⚙</button>
          <button id="match-controls-btn" class="tool-btn" type="button">? Keys</button>
          <button id="match-touch-btn" class="tool-btn ${touchOn ? 'active' : ''}" type="button">${touchOn ? 'Touch On' : 'Touch'}</button>
          <button id="match-crt-btn" class="tool-btn ${crtOn ? 'active' : ''}" type="button">CRT</button>
          <button id="match-mute-btn" class="tool-btn" type="button">${muted ? 'SFX Off' : 'SFX On'}</button>
          <button id="match-leave-btn" class="tool-btn" type="button">${isSolo ? 'Exit' : 'Leave'}</button>
        </div>
      </div>

      <div id="controls-popover" class="controls-popover" style="display:none;">
        <h3>${meta.title} Controls</h3>
        <div class="controls-table">
          ${meta.controlsLegend
            .map(
              (c) => `
            <span class="kbd">${c.keys}</span>
            <span>${c.label}</span>
          `
            )
            .join('')}
        </div>
      </div>

      <div id="countdown-gantry" class="countdown-gantry" style="display:none;">
        <div class="gantry-lights">
          <div id="lamp-1" class="gantry-lamp"></div>
          <div id="lamp-2" class="gantry-lamp"></div>
          <div id="lamp-3" class="gantry-lamp"></div>
        </div>
        <div id="gantry-text" class="gantry-text"></div>
      </div>

      <div id="spectator-ribbon" class="spectator-ribbon" style="display:none;"></div>
      <div id="toast-stack" class="toast-stack"></div>
      <div id="modal-slot"></div>
    </div>
  `;
}

export function renderResultModalHtml(
  result: MatchSummary,
  isSolo: boolean,
  isHost: boolean,
  nextMatchupText?: string
): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const scorecardHtml = result.scorecard
    ? `
      <div style="background:rgba(9,13,22,0.65); border:1px solid var(--line-subtle); border-radius:8px; padding:12px;">
        <div class="field-label" style="margin-bottom:8px; text-align:center;">Judges' Scorecard</div>
        <table class="leaderboard">
          <thead>
            <tr>
              <th>Round</th>
              <th>${esc(result.scorecard.p1Name)}</th>
              <th>${esc(result.scorecard.p2Name)}</th>
            </tr>
          </thead>
          <tbody>
            ${result.scorecard.rounds
              .map(
                (r) => `
              <tr>
                <td>R${r.round}</td>
                <td>${r.p1Score}${r.p2Knockdowns > 0 ? ` (${r.p2Knockdowns} KD)` : ''}</td>
                <td>${r.p2Score}${r.p1Knockdowns > 0 ? ` (${r.p1Knockdowns} KD)` : ''}</td>
              </tr>
            `
              )
              .join('')}
            <tr class="winner">
              <td><strong>TOTAL</strong></td>
              <td><strong>${result.scorecard.p1Total}</strong></td>
              <td><strong>${result.scorecard.p2Total}</strong></td>
            </tr>
          </tbody>
        </table>
      </div>
    `
    : '';

  return `
    <div class="modal-backdrop">
      <div class="modal-card">
        <div class="result-header">
          <div class="kicker">${esc(result.title)}</div>
          <h2>${esc(result.winnerName)} WINS</h2>
          <p>${esc(result.subtitle)}</p>
        </div>

        <table class="leaderboard">
          <thead>
            <tr>
              <th>#</th>
              <th>Player</th>
              <th>Pick</th>
              <th>${esc(result.rows[0]?.primaryStatLabel || 'Result')}</th>
              ${result.rows[0]?.secondaryStatLabel ? `<th>${esc(result.rows[0].secondaryStatLabel)}</th>` : ''}
            </tr>
          </thead>
          <tbody>
            ${result.rows
              .map(
                (row) => `
              <tr class="${row.rank === 1 ? 'winner' : ''}">
                <td><strong>#${row.rank}</strong></td>
                <td>
                  <span style="display:inline-block; width:8px; height:8px; border-radius:2px; background:${row.accentColor}; margin-right:6px;"></span>
                  ${esc(row.name)}${row.isBot ? ' <span class="tag-chip">AI</span>' : ''}
                </td>
                <td style="color:var(--text-muted);">${esc(row.selectionName)}</td>
                <td><strong>${esc(row.primaryStatValue)}</strong></td>
                ${row.secondaryStatValue ? `<td style="color:var(--text-muted);">${esc(row.secondaryStatValue)}</td>` : ''}
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>

        ${scorecardHtml}
        ${nextMatchupText ? `<div class="status-banner info" style="text-align:center;">${esc(nextMatchupText)}</div>` : ''}

        <div class="modal-actions">
          ${
            isSolo
              ? `
                <button id="res-rematch-btn" class="btn btn-primary" type="button">Play Again</button>
                <button id="res-lobby-btn" class="btn btn-ghost" type="button">Change Mode</button>
              `
              : isHost
              ? `
                <button id="res-rematch-btn" class="btn btn-primary" type="button">Quick Rematch</button>
                <button id="res-lobby-btn" class="btn btn-cyan" type="button">Back to Lobby</button>
                <button id="res-leave-btn" class="btn btn-ghost" type="button">Leave Room</button>
              `
              : `
                <div style="font-size:0.86rem; color:var(--text-muted); width:100%; text-align:center;">Waiting for Host to start rematch or return to lobby…</div>
                <button id="res-leave-btn" class="btn btn-ghost btn-sm" type="button">Leave Room</button>
              `
          }
        </div>
      </div>
    </div>
  `;
}

export function renderHostDisconnectedModalHtml(): string {
  return `
    <div class="modal-backdrop">
      <div class="modal-card" style="text-align:center;">
        <div class="result-header">
          <div class="kicker" style="color:var(--accent-coral);">Connection Lost</div>
          <h2>Host Disconnected</h2>
          <p>The room host left the session. Return to the main menu to start a new room or practice solo.</p>
        </div>
        <div class="modal-actions">
          <button id="host-dc-home-btn" class="btn btn-primary" type="button">Return to Menu</button>
        </div>
      </div>
    </div>
  `;
}
