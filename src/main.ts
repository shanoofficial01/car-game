import './style.css';
import { sound } from './engine/audio';
import { drawCrtOverlay, resizeCanvasHiDPI } from './engine/canvasUtils';
import { GameLoop } from './engine/gameLoop';
import { InputManager } from './engine/input';
import { createGameEngine, getModeMeta } from './games/registry';
import type { GameModeEngine } from './games/types';
import type { MatchStartPayload } from './net/protocol';
import {
  defaultSelectionForMode,
  defaultTrackForMode,
  RoomManager,
} from './net/roomManager';
import {
  cameraModeLabel,
  cycleCameraMode,
  getSettings,
  subscribeSettings,
  updateSettings,
} from './engine/settings';
import {
  type GameEvent,
  type GameModeId,
  type HudSnapshot,
  type LobbyState,
  type MatchSummary,
  type TransportKind,
} from './types/shared';
import { renderHomeView } from './ui/homeView';
import { renderLobbyView } from './ui/lobbyView';
import {
  buildMatchShellHtml,
  renderHostDisconnectedModalHtml,
  renderResultModalHtml,
} from './ui/matchOverlay';
import { openSettingsModal } from './ui/settingsModal';
import { TouchControls } from './ui/touchControls';

const NAME_STORAGE_KEY = 'turbo-arcade-callsign';

class TurboArcadeApp {
  private root: HTMLElement;
  private input = new InputManager();
  private loop: GameLoop;
  private room: RoomManager;

  private screen: 'home' | 'lobby' | 'match' = 'home';
  private playerName = 'RACER';
  private transport: TransportKind = 'peerjs';
  private wsUrl = 'ws://localhost:8787';
  private prefillCode = '';
  private homeError = '';
  private homeBusy = '';
  private copyNotice = '';
  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  private isSolo = false;
  private soloMode: GameModeId = 'car-race';
  private soloTrackId = 'coastal';
  private activeMode: GameModeId = 'car-race';
  private activeEngine: GameModeEngine | null = null;
  private activeCanvas: HTMLCanvasElement | null = null;
  private touchControls: TouchControls | null = null;
  private touchEnabled = false;
  private crtEnabled = false;

  private matchTick = 0;
  private inputSeq = 0;
  private ackSeqs: Record<string, number> = {};
  private pendingNetEvents: GameEvent[] = [];
  private resultShown = false;
  private lastResult: MatchSummary | null = null;
  private lastCountdownShown = -99;
  private activeLocalId = 'solo-local';

  private hudState: HudSnapshot = {
    mode: 'car-race',
    phaseLabel: '',
    primaryMetric: '',
    secondaryMetric: '',
    timerText: '',
    speedRatio: 0,
    isEngineActive: false,
    countdown: -1,
  };

  constructor(root: HTMLElement) {
    this.root = root;
    this.touchEnabled =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 720);

    try {
      const saved = localStorage.getItem(NAME_STORAGE_KEY);
      if (saved) this.playerName = saved.slice(0, 16);
    } catch {
      // ignore
    }

    // Read invite URL parameters if present (?room=CODE&transport=...&ws=...)
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) this.prefillCode = roomParam.toUpperCase().slice(0, 6);
    const tParam = params.get('transport');
    if (tParam === 'peerjs' || tParam === 'websocket' || tParam === 'local-tab') {
      this.transport = tParam;
    }
    const wsParam = params.get('ws');
    if (wsParam) this.wsUrl = wsParam;

    const initialSettings = getSettings();
    this.crtEnabled = initialSettings.crtFilter;
    sound.setVolume(initialSettings.sfxVolume);

    subscribeSettings((s) => {
      sound.setVolume(s.sfxVolume);
      this.crtEnabled = s.crtFilter;
      const crtBtn = this.root.querySelector('#match-crt-btn');
      crtBtn?.classList.toggle('active', this.crtEnabled);
      const camBtn = this.root.querySelector('#match-cam-btn');
      if (camBtn) camBtn.textContent = `CAM ${cameraModeLabel(s.cameraMode)}`;
      if (this.screen === 'match' && this.touchControls) {
        this.touchControls.configure(this.activeMode, this.touchEnabled);
      }
    });

    this.input.attach();

    this.loop = new GameLoop(
      (dt) => this.updateMatch(dt),
      () => this.renderMatch()
    );

    this.room = new RoomManager({
      onLobbyChanged: (state) => {
        if (this.screen === 'lobby') this.renderLobby(state);
      },
      onStatusChanged: (_status, detail) => {
        if (this.screen === 'home' && detail && this.homeBusy) {
          this.homeBusy = detail;
          this.renderHome();
        }
      },
      onError: (msg) => {
        if (this.screen === 'home') {
          this.homeError = msg;
          this.homeBusy = '';
          this.renderHome();
        } else {
          this.showToast(msg, true);
        }
      },
      onNotice: (text, kind) => {
        if (this.screen === 'match') {
          this.showToast(text, kind === 'disconnect' || kind === 'warn');
        }
      },
      onMatchStart: (payload) => this.enterMultiplayerMatch(payload),
      onRemoteInput: (playerId, seq, inp) => {
        this.ackSeqs[playerId] = seq;
        this.activeEngine?.setInput(playerId, inp, seq);
      },
      onSnapshot: (_tick, ackSeqs, state, events) => {
        const myId = this.room.getLocalId();
        this.activeEngine?.applySnapshot(state, events, myId, ackSeqs[myId] ?? 0);
        this.processEvents(events);
      },
      onRematch: (seed, participants, spectators) => {
        this.restartMultiplayerMatch(seed, participants, spectators);
      },
      onReturnLobby: () => {
        this.teardownMatch();
        this.screen = 'lobby';
        this.renderLobby(this.room.getState());
      },
      onPlayerDisconnectedMidMatch: (playerId, playerName) => {
        this.activeEngine?.handlePlayerDisconnect(playerId);
        this.showToast(`${playerName} disconnected — bot took over`, true);
      },
      onHostDisconnected: () => {
        this.loop.stop();
        sound.stopEngine();
        this.input.setGameplayActive(false);
        const modal = this.root.querySelector('#modal-slot');
        if (modal) {
          modal.innerHTML = renderHostDisconnectedModalHtml();
          modal.querySelector('#host-dc-home-btn')?.addEventListener('click', () => {
            this.leaveToHome();
          });
        }
      },
    });

    window.addEventListener('resize', () => {
      if (this.activeCanvas) resizeCanvasHiDPI(this.activeCanvas);
    });

    this.renderHome();
  }

  private saveName(name: string): void {
    const clean = (name || 'RACER').trim().slice(0, 16).toUpperCase();
    this.playerName = clean;
    try {
      localStorage.setItem(NAME_STORAGE_KEY, clean);
    } catch {
      // ignore
    }
  }

  private renderHome(): void {
    this.teardownMatch();
    this.screen = 'home';
    renderHomeView(
      this.root,
      {
        playerName: this.playerName,
        muted: sound.isMuted(),
        prefillCode: this.prefillCode,
        transport: this.transport,
        wsUrl: this.wsUrl,
        errorText: this.homeError,
        busyText: this.homeBusy,
      },
      {
        onNameChange: (n) => this.saveName(n),
        onToggleMute: () => {
          sound.unlock();
          sound.toggleMute();
          sound.playUiClick();
          this.renderHome();
        },
        onOpenSettings: () => {
          sound.unlock();
          sound.playUiClick();
          openSettingsModal(this.root);
        },
        onStartSolo: (mode) => {
          sound.unlock();
          sound.playUiClick();
          this.startSoloPractice(mode);
        },
        onCreateRoom: async (mode, transport, wsUrl) => {
          sound.unlock();
          sound.playUiClick();
          this.transport = transport;
          this.wsUrl = wsUrl || this.wsUrl;
          this.homeError = '';
          this.homeBusy = 'Opening private room…';
          this.renderHome();
          try {
            await this.room.createRoom(this.playerName, mode, {
              kind: transport,
              wsUrl: this.wsUrl,
            });
            this.homeBusy = '';
            this.screen = 'lobby';
            this.renderLobby(this.room.getState());
          } catch (err) {
            this.homeBusy = '';
            this.homeError = err instanceof Error ? err.message : 'Failed to create room.';
            this.renderHome();
          }
        },
        onJoinRoom: async (code, transport, wsUrl) => {
          sound.unlock();
          sound.playUiClick();
          this.transport = transport;
          this.wsUrl = wsUrl || this.wsUrl;
          this.prefillCode = code;
          this.homeError = '';
          this.homeBusy = `Joining room ${code}…`;
          this.renderHome();
          try {
            await this.room.joinRoom(code, this.playerName, {
              kind: transport,
              wsUrl: this.wsUrl,
            });
            this.homeBusy = '';
            this.screen = 'lobby';
            this.renderLobby(this.room.getState());
          } catch (err) {
            this.homeBusy = '';
            this.homeError = err instanceof Error ? err.message : 'Failed to join room.';
            this.renderHome();
          }
        },
      }
    );
  }

  private renderLobby(state: LobbyState): void {
    renderLobbyView(
      this.root,
      state,
      this.room.getLocalId(),
      this.room.isHost(),
      this.room.canStartMatch(),
      sound.isMuted(),
      this.copyNotice,
      {
        onModeChange: (m) => {
          sound.playUiClick();
          this.room.setMode(m);
        },
        onTrackChange: (t) => {
          sound.playUiClick();
          this.room.setTrack(t);
        },
        onSettingsChange: (p) => this.room.updateSettings(p),
        onSelectionChange: (sel) => {
          sound.playUiClick();
          this.room.setLocalSelection(sel);
        },
        onToggleReady: () => {
          sound.playUiClick();
          this.room.toggleLocalReady();
        },
        onStartMatch: () => {
          sound.playUiClick();
          this.room.startMatch();
        },
        onCopyCode: () => this.copyToClipboard(state.roomCode, 'CODE COPIED!'),
        onCopyInvite: () => this.copyToClipboard(this.room.getInviteUrl(), 'LINK COPIED!'),
        onLeaveRoom: () => {
          sound.playUiClick();
          this.leaveToHome();
        },
        onToggleMute: () => {
          sound.toggleMute();
          sound.playUiClick();
          this.renderLobby(this.room.getState());
        },
      }
    );
  }

  private async copyToClipboard(text: string, label: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    this.copyNotice = label;
    if (this.copyTimer) clearTimeout(this.copyTimer);
    if (this.screen === 'lobby') this.renderLobby(this.room.getState());
    this.copyTimer = setTimeout(() => {
      this.copyNotice = '';
      if (this.screen === 'lobby') this.renderLobby(this.room.getState());
    }, 1800);
  }

  private startSoloPractice(mode: GameModeId): void {
    this.isSolo = true;
    this.soloMode = mode;
    this.soloTrackId = defaultTrackForMode(mode);
    this.activeMode = mode;
    this.activeLocalId = 'solo-local';

    const engine = createGameEngine(mode);
    engine.init({
      trackId: this.soloTrackId,
      seed: Math.floor(Math.random() * 99999),
      isHost: true,
      isSolo: true,
      localPlayerId: this.activeLocalId,
      participants: [
        {
          id: this.activeLocalId,
          name: this.playerName,
          isHost: true,
          connected: true,
          ready: true,
          selectionId: defaultSelectionForMode(mode),
          colorIndex: 0,
          pingMs: 0,
          joinedAt: Date.now(),
          role: 'player',
          queuePosition: 0,
        },
      ],
      spectators: [],
      settings: { laps: 3, rounds: 3, fillWithBots: true, maxPlayers: 4 },
    });

    this.mountMatchShell(mode, getModeMeta(mode).tracks[0].name, engine);
  }

  private enterMultiplayerMatch(payload: MatchStartPayload): void {
    this.isSolo = false;
    this.activeMode = payload.mode;
    this.activeLocalId = this.room.getLocalId();

    const participants = payload.participants
      .map((id) => payload.roster.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    const spectators = payload.spectators
      .map((id) => payload.roster.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));

    const engine = createGameEngine(payload.mode);
    engine.init({
      trackId: payload.trackId,
      seed: payload.seed,
      isHost: this.room.isHost(),
      isSolo: false,
      localPlayerId: this.activeLocalId,
      participants,
      spectators,
      settings: payload.settings,
      });

    const trackMeta = getModeMeta(payload.mode).tracks.find((t) => t.id === payload.trackId);
    this.mountMatchShell(payload.mode, trackMeta?.name || payload.trackId.toUpperCase(), engine);
  }

  private restartMultiplayerMatch(seed: number, participants?: string[], spectators?: string[]): void {
    const st = this.room.getState();
    const pIds = participants || st.players.filter((p) => p.role === 'player' && p.connected).map((p) => p.id);
    const sIds = spectators || st.players.filter((p) => p.role === 'spectator' && p.connected).map((p) => p.id);
    this.enterMultiplayerMatch({
      mode: st.mode,
      trackId: st.trackId,
      seed,
      participants: pIds,
      spectators: sIds,
      settings: st.settings,
      roster: st.players,
    });
  }

  private mountMatchShell(mode: GameModeId, trackName: string, engine: GameModeEngine): void {
    this.teardownMatch();
    this.screen = 'match';
    this.activeEngine = engine;
    this.matchTick = 0;
    this.inputSeq = 0;
    this.ackSeqs = {};
    this.pendingNetEvents = [];
    this.resultShown = false;
    this.lastResult = null;
    this.lastCountdownShown = -99;

    this.root.innerHTML = buildMatchShellHtml(
      mode,
      trackName,
      sound.isMuted(),
      this.touchEnabled,
      this.crtEnabled,
      this.isSolo,
      cameraModeLabel(getSettings().cameraMode),
      this.room.getState().roomCode
    );

    const canvas3d = this.root.querySelector('#game-canvas-3d') as HTMLCanvasElement | null;
    if (canvas3d && mode !== 'ufc-fight' && engine.attachCanvas3D) {
      engine.attachCanvas3D(canvas3d);
    }

    const canvas = this.root.querySelector('#game-canvas') as HTMLCanvasElement;
    this.activeCanvas = canvas;
    resizeCanvasHiDPI(canvas);

    const shell = this.root.querySelector('.match-shell') as HTMLElement;
    shell.classList.toggle('has-touch', this.touchEnabled);
    this.touchControls = new TouchControls(shell, this.input);
    this.touchControls.configure(mode, this.touchEnabled);

    const controlsPopover = this.root.querySelector('#controls-popover') as HTMLElement;
    this.root.querySelector('#match-cam-btn')?.addEventListener('click', () => {
      sound.playUiClick();
      cycleCameraMode();
    });
    this.root.querySelector('#match-settings-btn')?.addEventListener('click', () => {
      sound.playUiClick();
      openSettingsModal(shell);
    });
    this.root.querySelector('#match-controls-btn')?.addEventListener('click', () => {
      controlsPopover.style.display = controlsPopover.style.display === 'none' ? 'block' : 'none';
    });
    const touchBtn = this.root.querySelector('#match-touch-btn') as HTMLElement | null;
    if (touchBtn) {
      touchBtn.classList.toggle('active', this.touchEnabled);
      touchBtn.textContent = this.touchEnabled ? 'Touch On' : 'Touch';
      touchBtn.addEventListener('click', () => {
        this.touchEnabled = !this.touchEnabled;
        shell.classList.toggle('has-touch', this.touchEnabled);
        this.touchControls?.setVisible(this.touchEnabled);
        touchBtn.classList.toggle('active', this.touchEnabled);
        touchBtn.textContent = this.touchEnabled ? 'Touch On' : 'Touch';
      });
    }
    this.root.querySelector('#match-crt-btn')?.addEventListener('click', (e) => {
      const next = !this.crtEnabled;
      updateSettings({ crtFilter: next });
      (e.target as HTMLElement).classList.toggle('active', next);
    });
    this.root.querySelector('#match-mute-btn')?.addEventListener('click', (e) => {
      sound.unlock();
      const muted = sound.toggleMute();
      (e.target as HTMLElement).textContent = muted ? 'SFX Off' : 'SFX On';
    });
    this.root.querySelector('#match-leave-btn')?.addEventListener('click', () => {
      sound.playUiClick();
      if (this.isSolo) {
        this.leaveToHome();
      } else if (this.room.isHost()) {
        this.room.returnToLobby();
      } else {
        this.leaveToHome();
      }
    });

    this.input.setGameplayActive(true);
    this.loop.start();
  }

  private teardownMatch(): void {
    this.loop.stop();
    sound.stopEngine();
    this.input.setGameplayActive(false);
    this.activeEngine?.dispose?.();
    this.activeEngine = null;
    this.activeCanvas = null;
    this.touchControls = null;
  }

  private leaveToHome(): void {
    this.teardownMatch();
    this.room.leave();
    this.homeError = '';
    this.homeBusy = '';
    this.renderHome();
  }

  private showToast(text: string, warn = false): void {
    const stack = this.root.querySelector('#toast-stack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = `toast ${warn ? 'warn' : ''}`;
    el.textContent = text;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  private processEvents(events: GameEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'countdown') {
        sound.playCountdown(false);
      } else if (ev.type === 'go') {
        sound.playCountdown(true);
      } else if (ev.sfx) {
        switch (ev.sfx) {
          case 'nitro':
            sound.playNitro();
            break;
          case 'cannon':
            sound.playCannon();
            break;
          case 'missile':
            sound.playMissileLaunch();
            break;
          case 'lock':
            sound.playTargetLock();
            break;
          case 'explosion':
            sound.playExplosion();
            break;
          case 'impact_light':
            sound.playImpact(false);
            break;
          case 'impact_heavy':
            sound.playImpact(true);
            break;
          case 'whoosh_light':
            sound.playWhoosh(false);
            break;
          case 'whoosh_heavy':
            sound.playWhoosh(true);
            break;
          case 'parry':
            sound.playParry();
            break;
          case 'ko_bell':
            sound.playKoBell();
            break;
          case 'victory':
            sound.playVictoryFanfare();
            break;
          case 'pickup':
            sound.playPickup();
            break;
          case 'checkpoint':
            sound.playCheckpoint();
            break;
          case 'lap':
            sound.playLap();
            break;
          case 'emp':
            sound.playEmp();
            break;
        }
      }
    }
  }

  private updateMatch(dt: number): void {
    const engine = this.activeEngine;
    if (!engine) return;

    const localInput = this.input.getSnapshot();

    if (this.isSolo || this.room.isHost()) {
      engine.setInput(this.activeLocalId, localInput);
      engine.step(dt);
      const events = engine.drainEvents();
      this.processEvents(events);
      if (!this.isSolo && events.length > 0) {
        this.pendingNetEvents.push(...events);
      }

      this.matchTick++;
      // Broadcast snapshots at 30Hz to keep bandwidth silky and responsive
      if (!this.isSolo && this.matchTick % 2 === 0) {
        this.room.broadcastSnapshot(this.matchTick, this.ackSeqs, engine.getSnapshot(), this.pendingNetEvents);
        this.pendingNetEvents = [];
      }
    } else {
      this.inputSeq++;
      this.room.sendLocalInput(this.inputSeq, localInput);
      engine.predictLocal(this.activeLocalId, localInput, dt);
    }

    const res = engine.getMatchResult();
    if (res && !this.resultShown) {
      this.resultShown = true;
      this.lastResult = res;
      sound.stopEngine();
      this.showResultModal(res);
    }
  }

  private showResultModal(result: MatchSummary): void {
    const slot = this.root.querySelector('#modal-slot');
    if (!slot) return;

    let nextMatchupText = '';
    if (!this.isSolo && result.mode === 'ufc-fight') {
      const specs = this.room.getState().players.filter((p) => p.connected && p.role === 'spectator');
      if (specs.length > 0) {
        const nextCh = specs.sort((a, b) => a.queuePosition - b.queuePosition)[0];
        nextMatchupText = `Next Matchup: ${result.winnerName} vs ${nextCh.name}`;
      }
    }

    slot.innerHTML = renderResultModalHtml(result, this.isSolo, this.room.isHost(), nextMatchupText);
    slot.querySelector('#res-rematch-btn')?.addEventListener('click', () => {
      sound.playUiClick();
      if (this.isSolo) {
        this.startSoloPractice(this.soloMode);
      } else {
        this.room.triggerRematch(this.lastResult);
      }
    });
    slot.querySelector('#res-lobby-btn')?.addEventListener('click', () => {
      sound.playUiClick();
      if (this.isSolo) {
        this.leaveToHome();
      } else {
        this.room.returnToLobby();
      }
    });
    slot.querySelector('#res-leave-btn')?.addEventListener('click', () => {
      sound.playUiClick();
      this.leaveToHome();
    });
  }

  private renderMatch(): void {
    const canvas = this.activeCanvas;
    const engine = this.activeEngine;
    if (!canvas || !engine) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = resizeCanvasHiDPI(canvas);
    ctx.clearRect(0, 0, width, height);

    engine.render(ctx, width, height, this.activeLocalId, this.hudState);

    if (this.crtEnabled) {
      drawCrtOverlay(ctx, width, height);
    }

    // Update continuous Web Audio engine hum
    sound.updateEngineHum(
      this.hudState.isEngineActive && !this.resultShown,
      this.hudState.speedRatio,
      Boolean(this.hudState.isJet)
    );

    // Update countdown light gantry
    const cv = this.hudState.countdown;
    if (cv !== this.lastCountdownShown) {
      this.lastCountdownShown = cv;
      const gantry = this.root.querySelector('#countdown-gantry') as HTMLElement | null;
      const l1 = this.root.querySelector('#lamp-1');
      const l2 = this.root.querySelector('#lamp-2');
      const l3 = this.root.querySelector('#lamp-3');
      const txt = this.root.querySelector('#gantry-text');
      if (gantry && l1 && l2 && l3 && txt) {
        if (cv < 0) {
          gantry.style.display = 'none';
        } else {
          gantry.style.display = 'flex';
          l1.className = `gantry-lamp ${cv === 0 ? 'green' : cv <= 3 ? 'red' : ''}`;
          l2.className = `gantry-lamp ${cv === 0 ? 'green' : cv <= 2 ? 'red' : ''}`;
          l3.className = `gantry-lamp ${cv === 0 ? 'green' : cv <= 1 ? 'red' : ''}`;
          txt.textContent = cv === 0 ? (this.activeMode === 'ufc-fight' ? 'FIGHT!' : 'GO!') : `${cv}`;
          txt.className = `gantry-text ${cv === 0 ? 'go' : ''}`;
        }
      }
    }

    // Spectator queue badge for 3+ player UFC rooms
    const ribbon = this.root.querySelector('#spectator-ribbon') as HTMLElement | null;
    if (ribbon) {
      if (this.hudState.isSpectator && this.hudState.spectatorQueueText) {
        ribbon.style.display = 'block';
        ribbon.textContent = this.hudState.spectatorQueueText;
      } else {
        ribbon.style.display = 'none';
      }
    }
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new TurboArcadeApp(appRoot);
}
