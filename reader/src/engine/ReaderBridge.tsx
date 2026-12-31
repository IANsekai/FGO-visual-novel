// SPDX-License-Identifier: AGPL-3.0-only
// Integration layer for the vendored SkyDream01/FGO_Reader ADV renderer.
// See THIRD_PARTY_NOTICES.md and reader/README.md for provenance.

import { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReaderView } from "../components/ReaderView";
import { compileFgoScript } from "../lib/scriptParser";
import { ScriptExecutor } from "../adv/executor";
import type { ScriptProgram } from "../adv/instruction";
import type { ChoiceTrail, ReaderBacklogEntry, Region, StoryLaunch } from "../types";
import type { PreparedCustomPackage, PreparedStory } from "../lib/storyPreparation";
import readerCss from "../styles.css?inline";
import readerRuntimeCss from "../adv/runtime.css?inline";
import { READER_BACKLOG_LIMIT } from "../types";
import { VoiceManager } from "../voice/VoiceManager";
import type { VoiceIndex } from "../voice/voiceIndex";

export interface ReaderScript {
  scriptId: string;
  text: string;
  title: string;
  subtitle?: string;
  /** Initial instruction cursor. Omit to use the renderer's own per-script progress. */
  startIndex?: number;
  choiceTrail?: ChoiceTrail;
}

export interface ReaderAssetUrls {
  backgrounds?: Record<string, string>;
  characters?: Record<string, string>;
  bgm?: Record<string, string>;
  images?: Record<string, string>;
  sounds?: Record<string, string>;
  movies?: Record<string, string>;
}

export interface ReaderStartPosition {
  scriptIndex?: number;
  scriptId?: string;
  position?: number;
  choiceTrail?: ChoiceTrail;
}

export interface ReaderEngineProgress {
  scriptIndex: number;
  scriptId: string;
  phase: "idle" | "message" | "choice" | "wait" | "ended" | string;
  position: number;
  messageOrdinal: number;
  messageTotal: number;
  choiceTrail: ChoiceTrail;
  backgroundId: string | null;
  speaker: string;
  snippet: string;
  completed: boolean;
}

export interface OpenReaderOptions {
  region: Region;
  masterName?: string;
  masterGender?: "male" | "female";
  title: string;
  subtitle?: string;
  scripts: ReaderScript[];
  assetUrls?: ReaderAssetUrls;
  /** Use pre-composed local character bitmaps without trying Atlas metadata. */
  offline?: boolean;
  start?: ReaderStartPosition;
  /** Best-effort mapping for saves written by the old stop-index engine. */
  legacyStepPtr?: number;
  /** Stable for one reading session so the backlog can span sections. */
  backlogKey?: string;
  /** Automatically advance to the next script/section when a script ends. */
  autoContinue?: boolean;
  nextSectionTitle?: string;
  onExit: () => void;
  onOpenSaves?: () => void;
  onNextSection?: () => void;
  onProgress?: (progress: ReaderEngineProgress) => void;
}

type CompiledScript = {
  program: ScriptProgram;
  startIndex: number;
  choiceTrail: ChoiceTrail;
};

interface ReaderPlan {
  initialScriptIndex: number;
  compiled: CompiledScript[];
  customPackage: PreparedCustomPackage | null;
  error?: string;
}

const EMPTY_MAPS: Required<ReaderAssetUrls> = {
  backgrounds: {},
  characters: {},
  bgm: {},
  images: {},
  sounds: {},
  movies: {},
};

function cleanMaps(maps: ReaderAssetUrls | undefined): Required<ReaderAssetUrls> {
  const result = { ...EMPTY_MAPS };
  for (const key of Object.keys(EMPTY_MAPS) as Array<keyof ReaderAssetUrls>) {
    const source = maps?.[key];
    result[key] = Object.fromEntries(
      Object.entries(source ?? {}).filter(([name, url]) => name && typeof url === "string" && url.length > 0),
    );
  }
  return result;
}

function prepareCustomPackage(
  assetUrls: Required<ReaderAssetUrls>,
  offlineCharacters = false,
): PreparedCustomPackage | null {
  const hasAssets = Object.values(assetUrls).some((map) => Object.keys(map).length > 0);
  if (!hasAssets) return null;
  const placeholder = <T extends Record<string, string>>(source: T) =>
    Object.fromEntries(Object.keys(source).map((key) => [key, `fgo-vn-local:${key}`]));
  return {
    id: "fgo-vn-local-store",
    translationAllowed: false,
    offlineCharacters,
    assets: {
      backgrounds: placeholder(assetUrls.backgrounds),
      characters: placeholder(assetUrls.characters),
      bgm: placeholder(assetUrls.bgm),
      images: placeholder(assetUrls.images),
      sounds: placeholder(assetUrls.sounds),
      movies: placeholder(assetUrls.movies),
    },
    assetUrls,
  };
}

/**
 * The previous renderer numbered every readable boundary, including the
 * section card. The new executor numbers instructions. This deliberately
 * conservative mapping keeps old resumes in the right message neighborhood
 * while new saves use the exact instruction cursor.
 */
function legacyCursor(programs: ScriptProgram[], legacyStepPtr: number) {
  if (!Number.isFinite(legacyStepPtr) || legacyStepPtr <= 1) {
    return { scriptIndex: 0, position: 0 };
  }
  let remaining = Math.trunc(legacyStepPtr) - 1;
  for (let scriptIndex = 0; scriptIndex < programs.length; scriptIndex += 1) {
    const program = programs[scriptIndex];
    const boundaries = [
      ...program.messageCatalog.map((entry) => entry.instructionIndex),
      ...program.choiceCatalog.map((entry) => entry.instructionIndex),
    ].sort((left, right) => left - right);
    if (boundaries.length === 0) continue;
    if (remaining < boundaries.length) {
      return { scriptIndex, position: boundaries[Math.max(0, remaining)] };
    }
    remaining -= boundaries.length;
  }
  const lastIndex = Math.max(0, programs.length - 1);
  return {
    scriptIndex: lastIndex,
    position: Math.max(0, programs[lastIndex]?.instructions.length - 1 || 0),
  };
}

/**
 * Old saves did not persist choices. To land near the saved boundary instead
 * of stopping at the first menu, walk the script with the default option at
 * each branch and keep only a trail that actually reaches the mapped target.
 * If no such path exists, the reader falls back to the first menu/start.
 */
function legacyReachableTrail(
  program: ScriptProgram,
  target: number,
  options: Pick<OpenReaderOptions, "region" | "masterName" | "masterGender">,
) {
  let trail: ChoiceTrail = [];
  for (let attempt = 0; attempt < 128; attempt += 1) {
    const executor = new ScriptExecutor(program, {
      masterName: options.masterName || "御主",
      masterGender: options.masterGender || "male",
      textSpeedMs: 28,
      reduceMotion: false,
    });
    executor.start({ startIndex: target, choiceTrail: trail });
    const snapshot = executor.getSnapshot();
    if (snapshot.position === target) return trail;
    if (snapshot.phase !== "choice" || !snapshot.choice) return null;
    trail = [...trail, { choiceId: snapshot.choice.key, optionIndex: 0 }];
  }
  return null;
}

interface BacklogSession {
  key: string;
  order: string[];
  logs: Map<string, ReaderBacklogEntry[]>;
}

let activeBacklogSession: BacklogSession | null = null;

function getBacklogSession(key: string) {
  if (!activeBacklogSession || activeBacklogSession.key !== key) {
    activeBacklogSession = { key, order: [], logs: new Map() };
  }
  return activeBacklogSession;
}

function readPriorBacklog(key: string, currentScriptId: string): ReaderBacklogEntry[] {
  const session = getBacklogSession(key);
  const entries: ReaderBacklogEntry[] = [];
  for (const scriptId of session.order) {
    if (scriptId === currentScriptId) continue;
    for (const entry of session.logs.get(scriptId) ?? []) {
      entries.push({ ...entry, historical: true });
    }
  }
  return entries;
}

function rememberScriptLog(key: string, scriptId: string, entries: ReaderBacklogEntry[]) {
  if (!scriptId) return;
  const session = getBacklogSession(key);
  const recent = entries.slice(-READER_BACKLOG_LIMIT);
  if (recent.length === 0) return;
  if (!session.logs.has(scriptId)) session.order.push(scriptId);
  session.logs.set(scriptId, recent.map((entry) => ({ ...entry })));
  pruneBacklog(session);
}

function pruneBacklog(session: BacklogSession) {
  let total = 0;
  for (const scriptId of session.order) total += session.logs.get(scriptId)?.length ?? 0;
  while (total > READER_BACKLOG_LIMIT && session.order.length > 0) {
    const oldestScriptId = session.order[0];
    const oldestLog = session.logs.get(oldestScriptId);
    if (!oldestLog || oldestLog.length === 0) {
      session.order.shift();
      session.logs.delete(oldestScriptId);
      continue;
    }
    const dropCount = Math.min(total - READER_BACKLOG_LIMIT, oldestLog.length);
    oldestLog.splice(0, dropCount);
    total -= dropCount;
    if (oldestLog.length === 0) {
      session.order.shift();
      session.logs.delete(oldestScriptId);
    }
  }
}

function buildPlan(options: OpenReaderOptions): ReaderPlan {
  const maps = cleanMaps(options.assetUrls);
  const customPackage = prepareCustomPackage(maps, Boolean(options.offline));
  const compiled: CompiledScript[] = [];
  let initialScriptIndex = 0;

  try {
    for (const script of options.scripts) {
      const program = compileFgoScript(script.text, script.scriptId, {
        region: options.region,
        masterName: options.masterName || "御主",
        masterGender: options.masterGender || "male",
      });
      compiled.push({ program, startIndex: 0, choiceTrail: [] });
    }
    if (compiled.length === 0) {
      return { initialScriptIndex: 0, compiled, customPackage, error: "当前小节没有可读脚本。" };
    }

    let legacyStart: { scriptIndex: number; position: number } | null = null;
    if (options.legacyStepPtr !== undefined && options.legacyStepPtr !== null) {
      legacyStart = legacyCursor(compiled.map((entry) => entry.program), options.legacyStepPtr);
    }

    const requestedIndex = Number(options.start?.scriptIndex);
    if (Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < compiled.length) {
      initialScriptIndex = requestedIndex;
    } else if (options.start?.scriptId) {
      const byId = compiled.findIndex((entry) => entry.program.scriptId === options.start?.scriptId);
      if (byId >= 0) initialScriptIndex = byId;
    } else if (legacyStart) {
      initialScriptIndex = legacyStart.scriptIndex;
    } else {
      initialScriptIndex = 0;
    }

    for (let index = 0; index < compiled.length; index += 1) {
      const script = options.scripts[index];
      const entry = compiled[index];
      const isInitial = index === initialScriptIndex;
      if (script.startIndex !== undefined) {
        entry.startIndex = Math.max(0, Math.min(entry.program.instructions.length - 1, script.startIndex));
        entry.choiceTrail = script.choiceTrail ?? [];
        continue;
      }
      if (isInitial && options.start?.position !== undefined) {
        entry.startIndex = Math.max(0, Math.min(entry.program.instructions.length - 1, options.start.position));
        entry.choiceTrail = options.start.choiceTrail ?? [];
        continue;
      }
      if (isInitial && legacyStart) {
        entry.startIndex = Math.max(0, Math.min(entry.program.instructions.length - 1, legacyStart.position));
        try {
          entry.choiceTrail = legacyReachableTrail(entry.program, entry.startIndex, options) ?? [];
        } catch {
          entry.choiceTrail = [];
        }
        continue;
      }
      entry.startIndex = 0;
      entry.choiceTrail = [];
    }

    return { initialScriptIndex, compiled, customPackage };
  } catch (error) {
    return {
      initialScriptIndex: 0,
      compiled,
      customPackage,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function ReaderRoot({ options }: { options: OpenReaderOptions }) {
  const plan = useMemo(() => buildPlan(options), [options]);
  const [scriptIndex, setScriptIndex] = useState(plan.initialScriptIndex);
  const currentScriptId = options.scripts[scriptIndex]?.scriptId ?? "";
  const backlogKey = options.backlogKey || "default";
  const previousLog = useMemo(
    () => readPriorBacklog(backlogKey, currentScriptId),
    [backlogKey, currentScriptId],
  );
  const rememberLog = useCallback(
    (entries: ReaderBacklogEntry[]) => rememberScriptLog(backlogKey, currentScriptId, entries),
    [backlogKey, currentScriptId],
  );
  const voiceHashTexts = useMemo(() => {
    const result: Record<string, string[]> = {};
    for (const script of options.scripts) {
      try {
        // Keep hashing independent of the player's chosen name/gender. The
        // offline index is built with these fixed values, while dialogue text
        // still renders with the live settings in `buildPlan`.
        const canonical = compileFgoScript(script.text, script.scriptId, {
          region: options.region,
          masterName: "御主",
          masterGender: "male",
        });
        result[script.scriptId] = canonical.messageCatalog.map((message) => message.text);
      } catch {
        result[script.scriptId] = [];
      }
    }
    return result;
  }, [options.region, options.scripts]);

  const voice = useMemo(() => {
    const desktop = (window as Window & {
      fgoDesktop?: {
        localProtocolBase?: string;
        getLocalVoiceIndex?: (scriptId: string) => Promise<unknown>;
        getSettings?: () => Promise<Record<string, unknown>>;
        updateSettings?: (patch: { voiceVolume?: number; voiceMuted?: boolean }) => Promise<unknown>;
      };
    }).fgoDesktop;
    if (!desktop?.getLocalVoiceIndex) return undefined;
    return new VoiceManager({
      getIndex: (scriptId) => desktop.getLocalVoiceIndex!(scriptId) as Promise<VoiceIndex | null>,
      getSettings: desktop.getSettings ? () => desktop.getSettings!() : undefined,
      updateSettings: desktop.updateSettings
        ? (patch) => desktop.updateSettings!(patch)
        : undefined,
      baseUrl: desktop.localProtocolBase || "fgo-local://data",
    });
  }, []);

  useEffect(() => {
    if (!voice) return;
    void voice.init();
    return () => voice.dispose();
  }, [voice]);

  useEffect(() => {
    if (voice && currentScriptId) void voice.prefetch(currentScriptId);
  }, [voice, currentScriptId]);

  const reportProgress = useCallback((progress: Omit<ReaderEngineProgress, "scriptIndex" | "scriptId">) => {
    const script = options.scripts[scriptIndex];
    if (!script) return;
    const payload = { ...progress, scriptIndex, scriptId: script.scriptId };
    options.onProgress?.(payload);
  }, [options, scriptIndex]);

  const onNext = useCallback(() => {
    if (scriptIndex + 1 < options.scripts.length) {
      setScriptIndex((current) => current + 1);
      return;
    }
    options.onNextSection?.();
  }, [options, scriptIndex]);

  useEffect(() => {
    if (!plan.error && options.scripts.length > 0) {
      const script = options.scripts[scriptIndex];
      if (script) document.title = `${options.title} · FGO 视觉小说`;
    }
  }, [options, plan.error, scriptIndex]);

  if (plan.error) {
    return (
      <div className="reader-shell">
        <div className="completion-panel" style={{ position: "absolute" }}>
          <small>RENDERER ERROR</small>
          <h2>剧情渲染失败</h2>
          <p>{plan.error}</p>
          <div>
            <button className="primary" onClick={options.onExit}>返回标题</button>
          </div>
        </div>
      </div>
    );
  }

  const compiled = plan.compiled[scriptIndex];
  const script = options.scripts[scriptIndex];
  const customPackage = plan.customPackage;
  const region = options.region;
  const subtitle = options.subtitle || options.title;
  const story: StoryLaunch = {
    region,
    scriptId: script.scriptId,
    scriptUrl: `fgo-vn://script/${script.scriptId}`,
    title: script.title || options.title,
    subtitle,
  };
  const prepared: PreparedStory = {
    program: compiled.program,
    steps: [],
    choiceTrail: compiled.choiceTrail,
    startIndex: compiled.startIndex,
    customPackage,
    japaneseStoryLoaded: false,
    remoteTranslationEligible: false,
    loadNote: "",
    dispose: () => undefined,
  };
  const hasNextScript = scriptIndex + 1 < options.scripts.length;
  const nextSectionStory: StoryLaunch | null = !hasNextScript && options.onNextSection && options.nextSectionTitle
    ? {
        region,
        scriptId: "next-section",
        scriptUrl: "fgo-vn://next-section",
        title: options.nextSectionTitle,
        subtitle,
      }
    : null;
  const nextStory = hasNextScript
    ? {
        region,
        scriptId: options.scripts[scriptIndex + 1].scriptId,
        scriptUrl: `fgo-vn://script/${options.scripts[scriptIndex + 1].scriptId}`,
        title: options.scripts[scriptIndex + 1].title || options.title,
        subtitle,
      }
    : nextSectionStory;

  return (
    <ReaderView
      key={`${script.scriptId}-${scriptIndex}`}
      story={story}
      prepared={prepared}
      nextStory={nextStory}
      previousLog={previousLog}
      onLog={rememberLog}
      autoContinue={options.autoContinue}
      onNext={onNext}
      onExit={options.onExit}
      onOpenSaves={options.onOpenSaves}
      onProgress={reportProgress}
      voice={voice}
      voiceHashTexts={voiceHashTexts[script.scriptId]}
    />
  );
}

let currentRoot: Root | null = null;
let currentHost: HTMLElement | null = null;
let titleBeforeOpen = "";

function closeReader() {
  const root = currentRoot;
  const host = currentHost;
  currentRoot = null;
  currentHost = null;
  try {
    root?.unmount();
  } finally {
    host?.remove();
    if (titleBeforeOpen) document.title = titleBeforeOpen;
  }
}

function openReader(options: OpenReaderOptions) {
  closeReader();
  titleBeforeOpen = document.title;
  const host = document.createElement("div");
  host.id = "fgo-reader-engine-host";
  host.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:block;";
  document.body.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.dataset.fgoReader = "engine-styles";
  // ReaderBridge owns a shadow root instead of the standalone entry's global
  // stylesheet, so runtime classes (communication, movies, effects, insertions)
  // must be injected alongside the main reader styles. `:root` does not match
  // anything inside a shadow tree, so map the reader's design tokens onto the
  // shadow host; otherwise every `var(--teal)`/`var(--gold-soft)` resolves empty
  // (or leaks the host application's unrelated `--gold` value).
  const shadowReaderCss = readerCss.replace(/:root\b/g, ":host");
  style.textContent = `${shadowReaderCss}\n${readerRuntimeCss}`;
  shadow.appendChild(style);
  const mount = document.createElement("div");
  mount.id = "fgo-reader-engine-root";
  shadow.appendChild(mount);
  currentHost = host;
  currentRoot = createRoot(mount);
  void ensureReaderFont();
  currentRoot.render(<ReaderRoot options={options} />);
}

let readerFontPromise: Promise<FontFace | null> | null = null;

/**
 * The bundled Noto Serif SC Medium is shared by the reader's dialogue,
 * choice and speaker-name typography. Register it on the document font set
 * (FontFace works for shadow-root descendants too) and resolve the URL at
 * runtime so the engine works from both app.asar and the override directory.
 */
function ensureReaderFont(): Promise<FontFace | null> {
  if (readerFontPromise) return readerFontPromise;
  if (typeof FontFace === "undefined" || !document.fonts) {
    readerFontPromise = Promise.resolve(null);
    return readerFontPromise;
  }
  const fontUrl = new URL("./assets/fonts/NotoSerifSC-Medium.woff2", document.baseURI).href;
  readerFontPromise = new FontFace("FGO Serif SC", `url("${fontUrl}")`, {
    weight: "500",
    style: "normal",
    display: "swap",
  })
    .load()
    .then((face) => {
      document.fonts.add(face);
      return face;
    })
    .catch(() => {
      readerFontPromise = null;
      return null;
    });
  return readerFontPromise;
}

declare global {
  interface Window {
    FGOReaderEngine?: {
      open: (options: OpenReaderOptions) => void;
      close: () => void;
      isOpen: () => boolean;
      analyzeScript: (text: string, scriptId: string, region?: Region) => {
        instructionCount: number;
        messageCount: number;
        choiceCount: number;
        messages: Array<{
          key: string;
          speaker: string;
          text: string;
          instructionIndex: number;
          line: number;
        }>;
        choices: Array<{
          key: string;
          options: string[];
          instructionIndex: number;
          line: number;
        }>;
        commands: Record<string, number>;
        instructions: Array<{
          index: number;
          tag: string;
          line: number;
          params: string[];
          raw: string;
        }>;
        diagnostics: Array<{ tag: string; line: number; reason: string }>;
      };
      debugReplay: (text: string, scriptId: string, startIndex: number, choiceTrail?: ChoiceTrail) => {
        phase: string;
        position: number;
        messageKey: string | null;
        messageSpeaker: string | null;
        messageText: string | null;
        choiceKey: string | null;
        choiceTrail: ChoiceTrail;
        log: Array<{ key: string; speaker: string; text: string }>;
        diagnostics: Array<{ tag: string; line: number; reason: string }>;
        trace: Array<{ index: number; tag: string; line: number; phase: string; status: string; decisions: number; restored: number }>;
      };
      version: string;
    };
  }
}

window.FGOReaderEngine = {
  open: openReader,
  close: closeReader,
  isOpen: () => Boolean(currentHost && currentHost.isConnected),
  analyzeScript: (text, scriptId, region = "CN") => {
    const program = compileFgoScript(text, scriptId, { region, masterName: "御主", masterGender: "male" });
    const commands: Record<string, number> = {};
    for (const instruction of program.instructions) {
      commands[instruction.tag] = (commands[instruction.tag] ?? 0) + 1;
    }
    return {
      instructionCount: program.instructions.length,
      messageCount: program.messageCatalog.length,
      choiceCount: program.choiceCatalog.length,
      messages: program.messageCatalog.map((message) => ({
        key: message.key,
        speaker: message.speaker,
        text: message.text,
        instructionIndex: message.instructionIndex,
        line: program.instructions[message.instructionIndex]?.line ?? 0,
      })),
      choices: program.choiceCatalog.map((choice) => ({
        key: choice.key,
        options: choice.options.map((option) => option.label),
        instructionIndex: choice.instructionIndex,
        line: program.instructions[choice.instructionIndex]?.line ?? 0,
      })),
      commands,
      instructions: program.instructions.map((instruction, index) => ({
        index,
        tag: instruction.tag,
        line: instruction.line,
        params: instruction.params,
        raw: instruction.raw,
      })),
      diagnostics: program.diagnostics,
    };
  },
  debugReplay: (text, scriptId, startIndex, choiceTrail = []) => {
    const program = compileFgoScript(text, scriptId, { region: "CN", masterName: "御主", masterGender: "male" });
    const executor = new ScriptExecutor(program, {
      masterName: "御主",
      masterGender: "male",
      textSpeedMs: 28,
      reduceMotion: false,
    });
    const trace: Array<{ index: number; tag: string; line: number; phase: string; status: string; decisions: number; restored: number }> = [];
    executor.onTrace = (event) => {
      if (event.index >= 340 && event.index <= 425) {
        trace.push({
          ...event,
          decisions: (executor as unknown as { decisions: unknown[] }).decisions.length,
          restored: (executor as unknown as { restored: unknown[] }).restored.length,
        });
      }
    };
    executor.start({ startIndex, choiceTrail });
    const snapshot = executor.getSnapshot();
    return {
      phase: snapshot.phase,
      position: snapshot.position,
      messageKey: snapshot.message?.key ?? null,
      messageSpeaker: snapshot.message?.speaker ?? null,
      messageText: snapshot.message
        ? program.messageCatalog.find((entry) => entry.key === snapshot.message?.key)?.text ?? null
        : null,
      choiceKey: snapshot.choice?.key ?? null,
      choiceTrail: snapshot.choiceTrail,
      log: snapshot.log,
      diagnostics: snapshot.diagnostics,
      trace,
    };
  },
  version: "fgo-reader-5a8e587+vn-bridge-voice-1",
};
