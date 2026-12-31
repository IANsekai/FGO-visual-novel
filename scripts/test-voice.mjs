import { mkdtemp, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const entry = path.join(root, "reader", "tests", "voice-invariants.test.ts");
const outputDir = await mkdtemp(path.join(tmpdir(), "fgo-voice-invariants-"));

try {
  const bundle = await rolldown({ input: entry, platform: "node" });
  const outputFile = path.join(outputDir, "voice-invariants.mjs");
  await bundle.write({ file: outputFile, format: "esm", sourcemap: false });
  await bundle.close();
  const result = spawnSync(process.execPath, [outputFile], { stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`Voice invariant tests failed with exit code ${result.status ?? "unknown"}`);
  }
} finally {
  await rm(outputDir, { recursive: true, force: true });
}
