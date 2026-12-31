// SPDX-License-Identifier: AGPL-3.0-only
//
// Independent offline voice track.  BGM and script SE stay in their own
// channels; this manager owns exactly one HTMLAudioElement and an independent
// duckFactor controller.

import {
  EMPTY_VOICE_STATE,
  normalizeCnTextForHash,
  resolveVoiceEntry,
  sha1Hex,
  type VoiceDialogueContext,
  type VoiceIndex,
  type VoiceIndexEntry,
  type VoiceManagerState,
  type VoicePlaybackStatus,
} from "./voiceIndex";
import { clampUnit, type VoiceDuckController, voiceDucking } from "./ducking";

export interface VoiceSettingsPatch {
  voiceVolume?: number;
  voiceMuted?: boolean;
}

export interface VoiceManagerOptions {
  getIndex: (scriptId: string) => Promise<VoiceIndex | null | unknown>;
  getSettings?: () => Promise<Record<string, unknown>>;
  updateSettings?: (patch: VoiceSettingsPatch) => Promise<unknown>;
  baseUrl?: string;
  audio?: HTMLAudioElement;
  ducking?: VoiceDuckController;
  hashText?: (text: string) => Promise<string>;
}

const DEFAULT_VOLUME = 0.85;
const SCRIPT_ID_RE = /^[A-Za-z0-9_-]+$/;

export class VoiceManager {
  private readonly options: VoiceManagerOptions;
  private readonly audio: HTMLAudioElement;
  private readonly ducking: VoiceDuckController;
  private readonly hashText: (text: string) => Promise<string>;
  private readonly listeners = new Set<() => void>();
  private readonly indexCache = new Map<string, Promise<VoiceIndex | null>>();
  private state: VoiceManagerState = { ...EMPTY_VOICE_STATE };
  private context: VoiceDialogueContext | null = null;
  private currentEntry: VoiceIndexEntry | null = null;
  private contextToken = 0;
  private initialized = false;
  private disposed = false;
  private audioHasSource = false;

  constructor(options: VoiceManagerOptions) {
    this.options = options;
    this.audio = options.audio ?? new Audio();
    this.ducking = options.ducking ?? voiceDucking;
    this.hashText = options.hashText ?? sha1Hex;
    this.audio.preload = "auto";
    this.audio.volume = 0;
    this.audio.addEventListener("ended", this.onEnded);
    this.audio.addEventListener("error", this.onError);
  }

  async init(): Promise<void> {
    if (this.initialized || this.disposed) return;
    this.initialized = true;
    if (!this.options.getSettings) return;
    try {
      const settings = await this.options.getSettings();
      if (this.disposed) return;
      this.updateState({
        volume: clampUnit(settings?.voiceVolume, DEFAULT_VOLUME),
        muted: settings?.voiceMuted === true,
      });
      this.applyAudioVolume();
    } catch {
      // Settings persistence is optional; a missing settings service must not
      // affect reading or voice playback.
    }
  }

  getState(): VoiceManagerState {
    return this.state;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  prefetch(scriptId: string): Promise<VoiceIndex | null> {
    return this.loadIndex(scriptId);
  }

  setVolume(value: number): void {
    const volume = clampUnit(value, DEFAULT_VOLUME);
    if (volume === this.state.volume) return;
    this.updateState({ volume });
    this.applyAudioVolume();
    this.syncDucking();
    this.persist({ voiceVolume: volume });
  }

  setMuted(muted: boolean): void {
    const next = muted === true;
    if (next === this.state.muted) return;
    this.updateState({ muted: next });
    this.applyAudioVolume();
    this.syncDucking();
    this.persist({ voiceMuted: next });
  }

  /**
   * Replace the current dialogue voice.  A new ordinal (or a choice/end/null
   * context) immediately pauses and clears the old audio element.
   */
  async setContext(context: VoiceDialogueContext | null): Promise<void> {
    if (this.disposed) return;
    const token = ++this.contextToken;
    this.clearAudio();
    this.currentEntry = null;
    if (
      !context
      || typeof context.scriptId !== "string"
      || !SCRIPT_ID_RE.test(context.scriptId)
      || !Number.isInteger(context.dialogueIndex)
      || context.dialogueIndex <= 0
    ) {
      this.context = null;
      this.updateState({
        status: "idle",
        hasVoice: false,
        scriptId: null,
        dialogueIndex: null,
      });
      this.syncDucking();
      return;
    }

    this.context = { ...context };
    this.updateState({
      status: "resolving",
      hasVoice: false,
      scriptId: context.scriptId,
      dialogueIndex: context.dialogueIndex,
    });

    const index = await this.loadIndex(context.scriptId);
    if (token !== this.contextToken || this.disposed) return;
    const candidate = index?.entries?.find(
      (entry) => entry?.dialogueIndex === context.dialogueIndex,
    ) ?? null;
    if (!candidate) {
      this.finishWithoutVoice(token);
      return;
    }

    let hash: string;
    try {
      hash = await this.hashText(normalizeCnTextForHash(context.hashText ?? context.cnText));
    } catch {
      this.finishWithError(token);
      return;
    }
    if (token !== this.contextToken || this.disposed) return;
    const resolved = resolveVoiceEntry(
      index,
      context.scriptId,
      context.dialogueIndex,
      hash,
    );
    if (!resolved.entry) {
      this.finishWithoutVoice(token);
      return;
    }

    this.currentEntry = resolved.entry;
    this.updateState({ status: "loading", hasVoice: true });
    await this.startPlayback(token);
  }

  /** Replay the matched current sentence, typically from the dialogue button. */
  replay(): void {
    if (this.disposed || !this.currentEntry) return;
    const token = ++this.contextToken;
    this.updateState({ status: "loading", hasVoice: true });
    void this.startPlayback(token);
  }

  /** Immediate interruption for back/jump/choice/exit; the replay entry is retained. */
  stop(): void {
    this.contextToken += 1;
    this.clearAudio();
    this.updateState({
      status: "idle",
      hasVoice: this.currentEntry !== null,
      scriptId: this.context?.scriptId ?? this.state.scriptId,
      dialogueIndex: this.context?.dialogueIndex ?? this.state.dialogueIndex,
    });
    this.syncDucking();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.contextToken += 1;
    this.clearAudio();
    this.audio.removeEventListener("ended", this.onEnded);
    this.audio.removeEventListener("error", this.onError);
    this.currentEntry = null;
    this.context = null;
    this.listeners.clear();
    this.ducking.reset();
  }

  private loadIndex(scriptId: string): Promise<VoiceIndex | null> {
    if (!scriptId || !SCRIPT_ID_RE.test(scriptId)) return Promise.resolve(null);
    const cached = this.indexCache.get(scriptId);
    if (cached) return cached;
    const request = Promise.resolve()
      .then(() => this.options.getIndex(scriptId))
      .then((value) => {
        if (!value || typeof value !== "object") return null;
        const index = value as VoiceIndex;
        return Array.isArray(index.entries) ? index : null;
      })
      .catch(() => null);
    this.indexCache.set(scriptId, request);
    return request;
  }

  private async startPlayback(token: number): Promise<void> {
    if (token !== this.contextToken || this.disposed || !this.currentEntry) return;
    const entry = this.currentEntry;
    const audio = this.audio;
    this.audioHasSource = true;
    audio.src = this.audioUrl(entry.audioRelPath);
    audio.currentTime = 0;
    this.applyAudioVolume();
    try {
      const result = audio.play();
      if (result && typeof result.then === "function") await result;
    } catch (error) {
      if (token !== this.contextToken || this.disposed) return;
      const name = error && typeof error === "object" && "name" in error
        ? String((error as { name?: unknown }).name)
        : "";
      if (name === "NotAllowedError") {
        // Browser autoplay policy: keep the replay affordance available.
        this.updateState({ status: "blocked", hasVoice: true });
        this.syncDucking();
        return;
      }
      this.finishWithError(token);
      return;
    }
    if (token !== this.contextToken || this.disposed) return;
    this.updateState({ status: "playing", hasVoice: true });
    this.syncDucking();
  }

  private finishWithoutVoice(token: number): void {
    if (token !== this.contextToken || this.disposed) return;
    this.currentEntry = null;
    this.updateState({ status: "idle", hasVoice: false });
    this.syncDucking();
  }

  private finishWithError(token: number): void {
    if (token !== this.contextToken || this.disposed) return;
    this.currentEntry = null;
    this.updateState({ status: "error", hasVoice: false });
    this.clearAudio();
    this.syncDucking();
  }

  private audioUrl(relativePath: string): string {
    const base = (this.options.baseUrl || "fgo-local://data").replace(/\/+$/, "");
    return `${base}/${relativePath.split("/").map(encodeURIComponent).join("/")}`;
  }

  private applyAudioVolume(): void {
    this.audio.volume = this.state.muted ? 0 : clampUnit(this.state.volume, DEFAULT_VOLUME);
  }

  private syncDucking(): void {
    const audible = !this.state.muted && clampUnit(this.state.volume, DEFAULT_VOLUME) > 0;
    this.ducking.setDucked(
      audible && this.state.status === "playing" && this.currentEntry !== null,
    );
  }

  private persist(patch: VoiceSettingsPatch): void {
    if (!this.options.updateSettings) return;
    void Promise.resolve()
      .then(() => this.options.updateSettings?.(patch))
      .catch(() => undefined);
  }

  private clearAudio(): void {
    this.audioHasSource = false;
    this.audio.pause();
    this.audio.removeAttribute("src");
    try {
      this.audio.load();
    } catch {
      // Some test doubles do not implement load().
    }
  }

  private updateState(patch: Partial<VoiceManagerState>): void {
    const next = { ...this.state, ...patch };
    if (
      next.volume === this.state.volume
      && next.muted === this.state.muted
      && next.status === this.state.status
      && next.hasVoice === this.state.hasVoice
      && next.scriptId === this.state.scriptId
      && next.dialogueIndex === this.state.dialogueIndex
    ) {
      return;
    }
    this.state = next;
    for (const listener of [...this.listeners]) listener();
  }

  private readonly onEnded = (): void => {
    if (this.disposed || !this.audioHasSource) return;
    this.updateState({ status: "ended", hasVoice: true });
    this.syncDucking();
  };

  private readonly onError = (): void => {
    if (this.disposed || !this.audioHasSource) return;
    // Missing/unsupported audio is a silent skip, never an uncaught reader error.
    this.currentEntry = null;
    this.updateState({ status: "error", hasVoice: false });
    this.clearAudio();
    this.syncDucking();
  };
}
