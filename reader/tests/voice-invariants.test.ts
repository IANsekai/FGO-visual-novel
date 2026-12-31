import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  EMPTY_VOICE_STATE,
  normalizeCnTextForHash,
  resolveVoiceEntry,
  sha1Hex,
  type VoiceIndex,
} from "../src/voice/voiceIndex";
import {
  VOICE_DUCK_FACTOR,
  VOICE_DUCK_IN_MS,
  VOICE_DUCK_OUT_MS,
  VoiceDuckController,
  duckFactorAt,
  effectiveBgmVolume,
} from "../src/voice/ducking";
import { VoiceManager } from "../src/voice/VoiceManager";
import { VOICE_AUTO_PAUSE_MS, voiceAutoPlaybackDelayMs } from "../src/lib/autoPlayback";

const sha1 = (text: string) => createHash("sha1").update(text).digest("hex");
const cnHash = (text: string) => sha1(normalizeCnTextForHash(text));
const close = (left: number, right: number) => assert.ok(Math.abs(left - right) < 1e-9, `${left} != ${right}`);

// ---------------------------------------------------------------------------
// Voice index hit and anti-misalignment checks
// ---------------------------------------------------------------------------
{
  const firstText = "………………………那个。\n现在不是早晨，也没到晚上，快醒醒，前辈。";
  const firstHash = cnHash(firstText);
  assert.equal(await sha1Hex(normalizeCnTextForHash(firstText)), firstHash);

  const entry = {
    scriptId: "0100000011",
    dialogueIndex: 4,
    cnHash: firstHash,
    assetId: "98001000",
    modelId: "mash_kyrielight",
    voiceKey: "ccdab371fca1",
    audioRelPath: "assets/Voice/mash_kyrielight/ccdab371fca1.opus",
    durationSec: 4.5365,
  };
  const index: VoiceIndex = {
    scriptId: "0100000011",
    modelId: "mash_kyrielight",
    entries: [entry],
  };

  const hit = resolveVoiceEntry(index, "0100000011", 4, firstHash);
  assert.equal(hit.entry?.voiceKey, "ccdab371fca1");
  assert.equal(hit.reason, undefined);

  // A shifted ordinal must not silently play another sentence's audio.
  const shifted = resolveVoiceEntry(index, "0100000011", 5, firstHash);
  assert.equal(shifted.entry, null);
  assert.equal(shifted.reason, "no-entry");

  // A stale CN script must be skipped even when the ordinal still matches.
  const staleText = resolveVoiceEntry(index, "0100000011", 4, cnHash("已经改写的台词"));
  assert.equal(staleText.entry, null);
  assert.equal(staleText.reason, "cn-hash-mismatch");

  assert.equal(resolveVoiceEntry(index, "0100000111", 4, firstHash).reason, "index-mismatch");
  assert.equal(resolveVoiceEntry(null, "0100000011", 4, firstHash).reason, "no-index");
  assert.equal(
    resolveVoiceEntry(
      { ...index, entries: [{ ...entry, audioRelPath: "assets/Voice/../../secret.opus" }] },
      "0100000011",
      4,
      firstHash,
    ).reason,
    "invalid-entry",
  );
}

// ---------------------------------------------------------------------------
// duckFactor is an independent multiplier, and the final volume is clamped
// strictly into [0, 1] even when authored targets or factors are out of range.
// ---------------------------------------------------------------------------
{
  close(effectiveBgmVolume(0.8, VOICE_DUCK_FACTOR, false), 0.464);
  assert.equal(effectiveBgmVolume(0.8, VOICE_DUCK_FACTOR, true), 0);
  assert.equal(effectiveBgmVolume(2, 2, false), 1);
  assert.equal(effectiveBgmVolume(0.8, -1, false), 0);
  assert.equal(effectiveBgmVolume(-0.5, 10, false), 0);
  assert.equal(effectiveBgmVolume(Number.NaN, VOICE_DUCK_FACTOR, false), 0);
  for (const target of [-2, 0, 0.2, 0.8, 1, 2, Number.NaN]) {
    for (const factor of [-2, 0, 0.58, 1, 2, Number.NaN]) {
      for (const muted of [false, true]) {
        const volume = effectiveBgmVolume(target, factor, muted);
        assert.ok(Number.isFinite(volume) && volume >= 0 && volume <= 1, `${target}/${factor}/${muted} -> ${volume}`);
      }
    }
  }
  assert.equal(duckFactorAt(1, VOICE_DUCK_FACTOR, 0, VOICE_DUCK_IN_MS), 1);
  close(duckFactorAt(1, VOICE_DUCK_FACTOR, 75, VOICE_DUCK_IN_MS), 0.79);
  assert.equal(duckFactorAt(1, VOICE_DUCK_FACTOR, 150, VOICE_DUCK_IN_MS), VOICE_DUCK_FACTOR);
  close(duckFactorAt(VOICE_DUCK_FACTOR, 1, 125, VOICE_DUCK_OUT_MS), 0.79);
  assert.equal(duckFactorAt(VOICE_DUCK_FACTOR, 1, 250, VOICE_DUCK_OUT_MS), 1);

  const controller = new VoiceDuckController();
  assert.equal(controller.target, 1);
  controller.setDucked(true, 1_000);
  assert.equal(controller.target, VOICE_DUCK_FACTOR);
  assert.equal(controller.factorAt(1_000), 1);
  assert.equal(controller.isAnimating(1_000), true);
  assert.equal(controller.isAnimating(1_150), false);
  assert.equal(controller.factorAt(1_150), VOICE_DUCK_FACTOR);
  controller.setDucked(false, 2_000);
  assert.equal(controller.target, 1);
  assert.equal(controller.factorAt(2_125), 0.79);
  assert.equal(controller.factorAt(2_250), 1);
}

// ---------------------------------------------------------------------------
// VoiceManager: an ordinal switch interrupts the old Audio element, a voice
// slot without a matching index restores BGM, natural end restores BGM, and
// audio failures are swallowed rather than becoming uncaught reader errors.
// ---------------------------------------------------------------------------
class FakeAudio {
  src = "";
  currentTime = 0;
  volume = 1;
  preload = "";
  paused = true;
  readonly playCalls: number[] = [];
  pauseCalls = 0;
  loadCalls = 0;
  private listeners = new Map<string, Set<() => void>>();

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set<() => void>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  removeAttribute(name: string): void {
    if (name === "src") this.src = "";
  }

  load(): void {
    this.loadCalls += 1;
  }

  pause(): void {
    this.paused = true;
    this.pauseCalls += 1;
  }

  play(): Promise<void> {
    this.playCalls.push(Date.now());
    this.paused = false;
    return Promise.resolve();
  }

  emit(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

{
  const texts = new Map<number, string>([
    [1, "第一句，有语音。"],
    [2, "第二句，没有语音。"],
    [3, "第三句，也有语音。"],
  ]);
  const index: VoiceIndex = {
    scriptId: "s1",
    modelId: "mash_kyrielight",
    entries: [1, 3].map((dialogueIndex) => ({
      scriptId: "s1",
      dialogueIndex,
      cnHash: cnHash(texts.get(dialogueIndex)!),
      assetId: "8001000",
      modelId: "mash_kyrielight",
      voiceKey: `key${dialogueIndex}`,
      audioRelPath: `assets/Voice/mash_kyrielight/key${dialogueIndex}.opus`,
      durationSec: 2,
    })),
  };
  const fake = new FakeAudio();
  const ducking = new VoiceDuckController();
  const manager = new VoiceManager({
    audio: fake as unknown as HTMLAudioElement,
    ducking,
    baseUrl: "fgo-local://data",
    hashText: async (text) => sha1(text),
    getIndex: async (scriptId) => (scriptId === "s1" ? index : null),
  });
  assert.equal(manager.getState().volume, EMPTY_VOICE_STATE.volume);

  await manager.setContext({
    scriptId: "s1",
    dialogueIndex: 1,
    cnText: texts.get(1)!,
    speaker: "玛修",
  });
  assert.equal(fake.src, "fgo-local://data/assets/Voice/mash_kyrielight/key1.opus");
  assert.equal(manager.getState().status, "playing");
  assert.equal(manager.getState().hasVoice, true);
  assert.equal(fake.paused, false);
  assert.equal(ducking.target, VOICE_DUCK_FACTOR);

  // Natural end: keep the replay affordance but restore BGM.
  fake.emit("ended");
  assert.equal(manager.getState().status, "ended");
  assert.equal(manager.getState().hasVoice, true);
  assert.equal(ducking.target, 1);

  // Replay is independent and remains available after natural end.
  manager.replay();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(manager.getState().status, "playing");
  assert.equal(ducking.target, VOICE_DUCK_FACTOR);

  // Next sentence has no voice: pause/clear the old element and fully un-duck.
  const pauseBefore = fake.pauseCalls;
  await manager.setContext({
    scriptId: "s1",
    dialogueIndex: 2,
    cnText: texts.get(2)!,
    speaker: "玛修",
  });
  assert.ok(fake.pauseCalls > pauseBefore);
  assert.equal(fake.src, "");
  assert.equal(manager.getState().status, "idle");
  assert.equal(manager.getState().hasVoice, false);
  assert.equal(ducking.target, 1);

  // Explicit stop interrupts immediately and retains the replay entry.
  await manager.setContext({
    scriptId: "s1",
    dialogueIndex: 3,
    cnText: texts.get(3)!,
    speaker: "玛修",
  });
  manager.stop();
  assert.equal(fake.src, "");
  assert.equal(manager.getState().status, "idle");
  assert.equal(manager.getState().hasVoice, true);
  assert.equal(ducking.target, 1);

  // A missing audio file is a silent skip, not a rejected promise.
  await manager.setContext({
    scriptId: "s1",
    dialogueIndex: 1,
    cnText: texts.get(1)!,
    speaker: "玛修",
  });
  fake.emit("error");
  assert.equal(manager.getState().status, "error");
  assert.equal(manager.getState().hasVoice, false);
  assert.equal(ducking.target, 1);
  manager.dispose();
}

// Auto playback uses the distilled voice pause, not the long text estimate.
assert.equal(voiceAutoPlaybackDelayMs(), VOICE_AUTO_PAUSE_MS);
assert.equal(VOICE_AUTO_PAUSE_MS, 600);

console.log(
  "Voice invariants passed: index hit/misalignment skip, clamped ducking, natural-end/interrupt recovery, auto pause",
);
