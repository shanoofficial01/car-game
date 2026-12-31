const STORAGE_KEY = 'turbo-arcade-muted';

/**
 * Lightweight procedural Web Audio API sound synthesizer.
 * Safely no-ops in headless/Node environments without AudioContext.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.85;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private lastDriftTime = 0;

  constructor() {
    try {
      if (typeof localStorage !== 'undefined') {
        this.muted = localStorage.getItem(STORAGE_KEY) === '1';
      }
    } catch {
      this.muted = false;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const length = this.ctx.sampleRate * 1.2;
      const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
      }
    } catch {
      // ignore storage errors
    }
    if (muted) {
      this.stopEngine();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.volume <= 0.001) {
      this.stopEngine();
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  private tone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume = 0.14,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || this.volume <= 0.001) return;
    const scaledVol = volume * this.volume;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(scaledVol, now + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, freq: number, q: number, volume = 0.12, type: BiquadFilterType = 'bandpass'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || this.volume <= 0.001) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playUiClick(): void {
    this.tone('square', 660, 880, 0.045, 0.06);
  }

  public playCountdown(isGo: boolean): void {
    if (isGo) {
      this.tone('square', 880, 1174, 0.26, 0.12);
      this.tone('sawtooth', 440, 880, 0.26, 0.08);
    } else {
      this.tone('square', 440, 392, 0.15, 0.1);
    }
  }

  public playNitro(): void {
    this.noise(0.32, 950, 1.4, 0.11, 'bandpass');
    this.tone('sawtooth', 160, 540, 0.25, 0.07);
  }

  public playDriftScreech(intensity: number): void {
    const now = performance.now();
    if (now - this.lastDriftTime < 110) return;
    this.lastDriftTime = now;
    const vol = Math.min(0.06, 0.02 + intensity * 0.04);
    this.noise(0.11, 1850 + intensity * 500, 7, vol, 'bandpass');
  }

  public playCannon(): void {
    this.tone('sawtooth', 520, 130, 0.07, 0.08);
    this.noise(0.05, 1600, 1.5, 0.045, 'highpass');
  }

  public playMissileLaunch(): void {
    this.noise(0.34, 720, 0.9, 0.13, 'bandpass');
    this.tone('sawtooth', 260, 920, 0.24, 0.08);
  }

  public playTargetLock(): void {
    this.tone('sine', 1320, 1320, 0.05, 0.07);
    this.tone('sine', 1760, 1760, 0.06, 0.07, 0.065);
  }

  public playExplosion(): void {
    this.noise(0.45, 220, 0.6, 0.22, 'lowpass');
    this.tone('sawtooth', 110, 28, 0.36, 0.16);
  }

  public playImpact(heavy: boolean): void {
    if (heavy) {
      this.tone('triangle', 170, 38, 0.18, 0.22);
      this.noise(0.14, 520, 0.9, 0.14, 'lowpass');
    } else {
      this.tone('triangle', 260, 80, 0.09, 0.13);
      this.noise(0.06, 1100, 1.2, 0.07, 'bandpass');
    }
  }

  public playWhoosh(heavy: boolean): void {
    this.noise(heavy ? 0.16 : 0.09, heavy ? 620 : 1200, 1.4, heavy ? 0.09 : 0.05, 'bandpass');
  }

  public playParry(): void {
    this.tone('square', 980, 1480, 0.1, 0.11);
    this.tone('triangle', 1975, 1320, 0.18, 0.1, 0.02);
  }

  public playKoBell(): void {
    const notes = [880, 1320, 1760];
    for (let ring = 0; ring < 3; ring++) {
      const delay = ring * 0.22;
      notes.forEach((f, i) => {
        this.tone('sine', f, f * 0.985, 0.55, 0.12 / (i + 1), delay);
      });
    }
  }

  public playPickup(): void {
    this.tone('triangle', 523, 659, 0.08, 0.1);
    this.tone('triangle', 659, 1046, 0.12, 0.1, 0.06);
  }

  public playCheckpoint(): void {
    this.tone('sine', 740, 987, 0.08, 0.06);
  }

  public playLap(): void {
    this.tone('square', 523, 659, 0.09, 0.08);
    this.tone('square', 659, 784, 0.09, 0.08, 0.09);
    this.tone('square', 1046, 1046, 0.18, 0.09, 0.18);
  }

  public playEmp(): void {
    this.tone('sawtooth', 980, 90, 0.35, 0.12);
    this.tone('square', 440, 65, 0.3, 0.07, 0.04);
  }

  public playVictoryFanfare(): void {
    const melody = [523, 659, 784, 1046];
    melody.forEach((f, i) => {
      this.tone('square', f, f, i === melody.length - 1 ? 0.38 : 0.11, 0.08, i * 0.11);
    });
  }

  public updateEngineHum(active: boolean, speedRatio: number, isJet = false): void {
    if (!active || this.muted || this.volume <= 0.001) {
      this.stopEngine();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.engineOsc || !this.engineGain || !this.engineFilter) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = isJet ? 'triangle' : 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.value = isJet ? 680 : 280;
      gain.gain.value = 0.0001;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      this.engineOsc = osc;
      this.engineFilter = filter;
      this.engineGain = gain;
    }

    const r = Math.max(0, Math.min(1.4, speedRatio));
    const now = ctx.currentTime;
    const baseFreq = isJet ? 120 + r * 240 : 52 + r * 145;
    this.engineOsc.type = isJet ? 'triangle' : 'sawtooth';
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(isJet ? 480 + r * 920 : 190 + r * 540, now, 0.05);
    const targetGain = (isJet ? 0.022 + r * 0.018 : 0.018 + r * 0.022) * this.volume;
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
  }

  public stopEngine(): void {
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
        this.engineOsc.disconnect();
      } catch {
        // already stopped
      }
      this.engineOsc = null;
    }
    if (this.engineFilter) {
      this.engineFilter.disconnect();
      this.engineFilter = null;
    }
    if (this.engineGain) {
      this.engineGain.disconnect();
      this.engineGain = null;
    }
  }
}

export const sound = new SoundEngine();
