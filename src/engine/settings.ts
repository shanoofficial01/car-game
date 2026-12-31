export type CameraMode = 'chase' | 'close' | 'hood';
export type TouchLayout = 'buttons' | 'joystick';
export type GraphicsQuality = 'high' | 'medium';

export interface GameSettings {
  cameraMode: CameraMode;
  autoAccelerate: boolean;
  touchLayout: TouchLayout;
  steerSensitivity: number;
  graphicsQuality: GraphicsQuality;
  sfxVolume: number;
  crtFilter: boolean;
}

type SettingsListener = (settings: GameSettings) => void;

const STORAGE_KEY = 'turbo-arcade-settings-v1';
const CAMERA_ORDER: CameraMode[] = ['chase', 'close', 'hood'];

function detectMobileDefault(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 720;
  } catch {
    return false;
  }
}

export function createDefaultSettings(): GameSettings {
  return {
    cameraMode: 'chase',
    autoAccelerate: detectMobileDefault(),
    touchLayout: 'buttons',
    steerSensitivity: 1.0,
    graphicsQuality: 'high',
    sfxVolume: 0.85,
    crtFilter: false,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sanitizeSettings(raw: Partial<GameSettings>, fallback: GameSettings): GameSettings {
  return {
    cameraMode:
      raw.cameraMode === 'chase' || raw.cameraMode === 'close' || raw.cameraMode === 'hood'
        ? raw.cameraMode
        : fallback.cameraMode,
    autoAccelerate: typeof raw.autoAccelerate === 'boolean' ? raw.autoAccelerate : fallback.autoAccelerate,
    touchLayout: raw.touchLayout === 'buttons' || raw.touchLayout === 'joystick' ? raw.touchLayout : fallback.touchLayout,
    steerSensitivity:
      typeof raw.steerSensitivity === 'number' && Number.isFinite(raw.steerSensitivity)
        ? Math.round(clamp(raw.steerSensitivity, 0.6, 1.6) * 100) / 100
        : fallback.steerSensitivity,
    graphicsQuality:
      raw.graphicsQuality === 'high' || raw.graphicsQuality === 'medium'
        ? raw.graphicsQuality
        : fallback.graphicsQuality,
    sfxVolume:
      typeof raw.sfxVolume === 'number' && Number.isFinite(raw.sfxVolume)
        ? Math.round(clamp(raw.sfxVolume, 0, 1) * 100) / 100
        : fallback.sfxVolume,
    crtFilter: typeof raw.crtFilter === 'boolean' ? raw.crtFilter : fallback.crtFilter,
  };
}

function loadSettings(): GameSettings {
  const defaults = createDefaultSettings();
  try {
    if (typeof localStorage !== 'undefined') {
      const str = localStorage.getItem(STORAGE_KEY);
      if (str) {
        return sanitizeSettings(JSON.parse(str) as Partial<GameSettings>, defaults);
      }
    }
  } catch {
    // ignore storage errors
  }
  return defaults;
}

let currentSettings: GameSettings = loadSettings();
const listeners = new Set<SettingsListener>();

function persistSettings(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(currentSettings));
    }
  } catch {
    // ignore storage errors
  }
}

export function getSettings(): GameSettings {
  return { ...currentSettings };
}

export function updateSettings(partial: Partial<GameSettings>): GameSettings {
  currentSettings = sanitizeSettings(partial, currentSettings);
  persistSettings();
  const snap = getSettings();
  listeners.forEach((fn) => fn(snap));
  return snap;
}

export function cycleCameraMode(): CameraMode {
  const idx = CAMERA_ORDER.indexOf(currentSettings.cameraMode);
  const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
  updateSettings({ cameraMode: next });
  return next;
}

export function resetSettingsForTest(): void {
  currentSettings = createDefaultSettings();
  listeners.clear();
}

export function subscribeSettings(listener: SettingsListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function cameraModeLabel(mode: CameraMode): string {
  switch (mode) {
    case 'chase':
      return 'CHASE';
    case 'close':
      return 'CLOSE';
    case 'hood':
      return 'HOOD';
  }
}
