// SPDX-License-Identifier: AGPL-3.0-only
//
// Voice-over BGM ducking.  The BGM envelope (script target, scene fades and
// mute) stays owned by useBgm; this module only supplies an independent
// multiplicative duckFactor so the authored BGM target is never overwritten.

export const VOICE_DUCK_FACTOR = 0.58;
export const VOICE_DUCK_IN_MS = 150;
export const VOICE_DUCK_OUT_MS = 250;

export function clampUnit(value: unknown, fallback = 0): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(0, Math.min(1, numeric));
}

/** Final HTMLMediaElement.volume for a BGM envelope and the independent duck multiplier. */
export function effectiveBgmVolume(
  targetVolume: number,
  duckFactor: number,
  muted: boolean,
): number {
  const base = clampUnit(targetVolume, 0);
  const duck = clampUnit(duckFactor, 1);
  const mute = muted ? 0 : 1;
  return clampUnit(base * duck * mute, 0);
}

export function duckFactorAt(
  startFactor: number,
  targetFactor: number,
  elapsedMs: number,
  durationMs: number,
): number {
  const start = clampUnit(startFactor, 1);
  const target = clampUnit(targetFactor, 1);
  if (!Number.isFinite(durationMs) || durationMs <= 0) return target;
  const elapsed = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  return clampUnit(start + (target - start) * clampUnit(elapsed / durationMs, 0), target);
}

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

type DuckListener = () => void;

/**
 * A tiny time-based animation state.  The singleton is used by VoiceManager
 * (to duck/un-duck) and by useBgm (to animate the actual Gain-less multiplier
 * via requestAnimationFrame).  Tests can pass explicit timestamps.
 */
export class VoiceDuckController {
  private from = 1;
  private targetValue = 1;
  private startedAt = 0;
  private durationMs = 0;
  private readonly listeners = new Set<DuckListener>();

  get target(): number {
    return this.targetValue;
  }

  setDucked(ducked: boolean, now = nowMs()): void {
    this.setTarget(ducked ? VOICE_DUCK_FACTOR : 1, now);
  }

  setTarget(target: number, now = nowMs()): void {
    const next = clampUnit(target, 1);
    if (next === this.targetValue) return;
    const current = this.factorAt(now);
    this.from = current;
    this.targetValue = next;
    this.startedAt = now;
    this.durationMs = Math.abs(next - current) < 1e-9
      ? 0
      : next < current
        ? VOICE_DUCK_IN_MS
        : VOICE_DUCK_OUT_MS;
    this.emit();
  }

  factorAt(now = nowMs()): number {
    if (this.durationMs <= 0) return this.targetValue;
    return duckFactorAt(
      this.from,
      this.targetValue,
      now - this.startedAt,
      this.durationMs,
    );
  }

  isAnimating(now = nowMs()): boolean {
    return this.durationMs > 0 && now - this.startedAt < this.durationMs;
  }

  subscribe(listener: DuckListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Stop voice playback, reset to full BGM immediately for a new reader session. */
  reset(): void {
    const changed = this.targetValue !== 1 || Math.abs(this.factorAt()) > 1e-9;
    this.from = 1;
    this.targetValue = 1;
    this.startedAt = nowMs();
    this.durationMs = 0;
    if (changed) this.emit();
  }

  private emit(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

export const voiceDucking = new VoiceDuckController();
