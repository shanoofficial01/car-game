import type { ControlInput } from '../types/shared';

export interface BufferedInput {
  seq: number;
  dt: number;
  input: ControlInput;
}

/**
 * Stores recent unacknowledged client inputs for client-side prediction
 * and reconciliation replay.
 */
export class InputHistoryBuffer {
  private entries: BufferedInput[] = [];
  private readonly maxEntries = 120;

  public push(seq: number, dt: number, input: ControlInput): void {
    this.entries.push({ seq, dt, input: { ...input } });
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
  }

  public acknowledge(ackSeq: number): void {
    while (this.entries.length > 0 && this.entries[0].seq <= ackSeq) {
      this.entries.shift();
    }
  }

  public getUnacked(): BufferedInput[] {
    return this.entries;
  }

  public clear(): void {
    this.entries.length = 0;
  }
}

export interface TimestampedSnapshot<T> {
  timeMs: number;
  tick: number;
  state: T;
}

/**
 * Buffers authoritative host snapshots and provides delayed interpolation timing
 * so remote entities glide smoothly despite network jitter.
 */
export class SnapshotInterpolator<T> {
  private buffer: TimestampedSnapshot<T>[] = [];
  private readonly interpDelayMs = 65;
  private readonly maxBuffer = 24;

  public push(tick: number, state: T, nowMs = Date.now()): void {
    this.buffer.push({ timeMs: nowMs, tick, state });
    if (this.buffer.length > this.maxBuffer) {
      this.buffer.shift();
    }
  }

  public clear(): void {
    this.buffer.length = 0;
  }

  public getBracket(nowMs = Date.now()): {
    older: T;
    newer: T;
    alpha: number;
  } | null {
    if (this.buffer.length === 0) return null;
    if (this.buffer.length === 1) {
      const only = this.buffer[0].state;
      return { older: only, newer: only, alpha: 1 };
    }
    const renderTime = nowMs - this.interpDelayMs;
    if (renderTime >= this.buffer[this.buffer.length - 1].timeMs) {
      const last = this.buffer[this.buffer.length - 1].state;
      return { older: last, newer: last, alpha: 1 };
    }
    for (let i = 0; i < this.buffer.length - 1; i++) {
      const a = this.buffer[i];
      const b = this.buffer[i + 1];
      if (renderTime >= a.timeMs && renderTime <= b.timeMs) {
        const span = Math.max(1, b.timeMs - a.timeMs);
        return { older: a.state, newer: b.state, alpha: (renderTime - a.timeMs) / span };
      }
    }
    const first = this.buffer[0].state;
    return { older: first, newer: first, alpha: 0 };
  }
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function reconcileScalar(predicted: number, authoritative: number, blend = 0.28): number {
  const err = authoritative - predicted;
  if (Math.abs(err) > 120) return authoritative;
  return predicted + err * blend;
}
