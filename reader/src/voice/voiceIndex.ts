// SPDX-License-Identifier: AGPL-3.0-only
//
// Voice index contract shared by the offline build and the reader.

export interface VoiceIndexEntry {
  scriptId: string;
  dialogueIndex: number;
  cnHash: string;
  assetId: string;
  modelId: string;
  voiceKey: string;
  audioRelPath: string;
  durationSec: number;
}

export interface VoiceIndex {
  scriptId?: string;
  modelId?: string;
  entries: VoiceIndexEntry[];
}

export interface VoiceDialogueContext {
  scriptId: string;
  dialogueIndex: number;
  /** Current CN text shown by the reader (for diagnostics / older indexes). */
  cnText: string;
  /** Canonical CN text used for the stable cnHash. Defaults to cnText. */
  hashText?: string;
  speaker: string;
}

export type VoiceLookupReason =
  | "no-index"
  | "index-mismatch"
  | "no-entry"
  | "cn-hash-mismatch"
  | "invalid-entry";

export interface VoiceLookupResult {
  entry: VoiceIndexEntry | null;
  reason?: VoiceLookupReason;
}

export type VoicePlaybackStatus =
  | "idle"
  | "resolving"
  | "loading"
  | "playing"
  | "ended"
  | "blocked"
  | "error";

export interface VoiceManagerState {
  volume: number;
  muted: boolean;
  status: VoicePlaybackStatus;
  hasVoice: boolean;
  scriptId: string | null;
  dialogueIndex: number | null;
}

export const EMPTY_VOICE_STATE: VoiceManagerState = Object.freeze({
  volume: 0.85,
  muted: false,
  status: "idle",
  hasVoice: false,
  scriptId: null,
  dialogueIndex: null,
});

export function normalizeCnTextForHash(text: string): string {
  const value = text || "";
  return value.normalize("NFC").replace(/\r\n?/g, "\n").trim();
}

export async function sha1Hex(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("WebCrypto is unavailable");
  const bytes = new TextEncoder().encode(text);
  const digest = await subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function isSafeVoiceAudioPath(value: string): boolean {
  if (typeof value !== "string" || value.length === 0 || value.includes("\\")) return false;
  if (!/^assets\/Voice\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\.opus$/.test(value)) return false;
  return value.split("/").every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

/**
 * A voice may play only when both the authored dialogue ordinal and the CN
 * text hash agree.  Wrong ordinals, stale indexes or changed source text all
 * fall through to a silent null result.
 */
export function resolveVoiceEntry(
  index: VoiceIndex | null,
  scriptId: string,
  dialogueIndex: number,
  cnHash: string,
): VoiceLookupResult {
  if (!index || !Array.isArray(index.entries)) return { entry: null, reason: "no-index" };
  if (index.scriptId && index.scriptId !== scriptId) return { entry: null, reason: "index-mismatch" };
  const entry = index.entries.find((candidate) => candidate?.dialogueIndex === dialogueIndex) ?? null;
  if (!entry) return { entry: null, reason: "no-entry" };
  if (entry.scriptId && entry.scriptId !== scriptId) return { entry: null, reason: "index-mismatch" };
  if (entry.cnHash !== cnHash) return { entry: null, reason: "cn-hash-mismatch" };
  if (
    !Number.isInteger(entry.dialogueIndex)
    || entry.dialogueIndex <= 0
    || typeof entry.assetId !== "string"
    || typeof entry.modelId !== "string"
    || typeof entry.voiceKey !== "string"
    || !Number.isFinite(entry.durationSec)
    || !isSafeVoiceAudioPath(entry.audioRelPath)
  ) {
    return { entry: null, reason: "invalid-entry" };
  }
  return { entry };
}
