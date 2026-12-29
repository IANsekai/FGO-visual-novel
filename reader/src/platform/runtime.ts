// Desktop-only adaptation of SkyDream01/FGO_Reader's platform/runtime.ts.
// Original project: https://github.com/SkyDream01/FGO_Reader (AGPL-3.0-only).
// The Android/Capacitor branches are intentionally removed for this Windows
// Electron build; the browser APIs and exported contract are kept compatible.

export const isAndroidNative = () => false;

export function resolveRuntimeRequestUrl(
  input: RequestInfo | URL,
  _androidNative = false,
) {
  const value = input instanceof Request ? input.url : String(input);
  // The upstream Vite/Android shells proxy this prefix. The Windows desktop
  // renderer is loaded from file://, so relative /atlas-api URLs would resolve
  // to a local disk path; send them to the public Atlas API explicitly.
  if (value.startsWith("/atlas-api/")) {
    return `https://api.atlasacademy.io/${value.slice("/atlas-api/".length)}`;
  }
  return value;
}

export function runtimeFetch(input: RequestInfo | URL, init?: RequestInit) {
  return fetch(resolveRuntimeRequestUrl(input), init);
}

export async function exportTextFile(fileName: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function toggleApplicationFullscreen() {
  if (document.fullscreenElement) {
    await document.exitFullscreen();
    return false;
  }
  await document.documentElement.requestFullscreen();
  return true;
}

export async function leaveApplicationFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen();
}

export async function openExternalUrl(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("只允许打开 HTTPS 外链");
  window.open(parsed.toString(), "_blank", "noopener,noreferrer");
}

type BackHandler = () => boolean | Promise<boolean>;
let runtimeInitialized = false;

export function registerAndroidBackHandler(_handler: BackHandler) {
  return () => undefined;
}

export function initializeRuntime() {
  if (runtimeInitialized) return;
  runtimeInitialized = true;
  document.documentElement.dataset.runtime = "web";
}
