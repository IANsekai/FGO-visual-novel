// SPDX-License-Identifier: AGPL-3.0-only
//
// Extract the exact dialogue catalog used by the FGO_Reader ADV engine.
// The offline voice pipeline uses this as the source of truth for dialogue
// numbering, speaker names and CN text hashes instead of re-implementing the
// script compiler in Python.

import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { rolldown } from "rolldown";

function parseArgs(argv) {
  const options = { cnDir: null, jpDir: null, out: null, scripts: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--cn-dir") options.cnDir = argv[++index];
    else if (arg === "--jp-dir") options.jpDir = argv[++index];
    else if (arg === "--out") options.out = argv[++index];
    else if (arg === "--help" || arg === "-h") options.help = true;
    else options.scripts.push(arg);
  }
  return options;
}

function usage() {
  return [
    "Usage: node scripts/voice/reader-catalog.mjs \\",
    "  --cn-dir <data/scripts> --jp-dir <data/scripts_jp> \\",
    "  --out <voice_build/catalog.json> <scriptId> [scriptId...]",
  ].join("\n");
}

const options = parseArgs(process.argv.slice(2));
if (options.help || !options.cnDir || !options.jpDir || !options.out || options.scripts.length === 0) {
  if (options.help) {
    console.log(usage());
    process.exit(0);
  }
  throw new Error(usage());
}

const repoRoot = path.resolve(new URL("../..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const tempDir = await mkdtemp(path.join(tmpdir(), "fgo-reader-catalog-"));

try {
  const bundle = await rolldown({
    input: path.join(repoRoot, "reader", "src", "lib", "scriptParser.ts"),
    platform: "node",
  });
  const parserFile = path.join(tempDir, "scriptParser.mjs");
  await bundle.write({ file: parserFile, format: "esm", sourcemap: false });
  await bundle.close();
  const { compileFgoScript } = await import(pathToFileURL(parserFile).href);

  const scripts = {};
  for (const scriptId of options.scripts) {
    scripts[scriptId] = {};
    for (const region of ["CN", "JP"]) {
      const directory = region === "CN" ? options.cnDir : options.jpDir;
      const text = await readFile(path.join(directory, `${scriptId}.txt`), "utf8");
      const program = compileFgoScript(text, scriptId, {
        region,
        masterName: "御主",
        masterGender: "male",
      });
      scripts[scriptId][region] = {
        scriptId,
        region,
        instructionsCount: program.instructions.length,
        messageCount: program.messageCatalog.length,
        choiceCount: program.choiceCatalog.length,
        messages: program.messageCatalog.map((message, index) => ({
          dialogueIndex: index + 1,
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
        instructions: program.instructions.map((instruction, index) => ({
          index,
          tag: instruction.tag,
          line: instruction.line,
          params: instruction.params,
          raw: instruction.raw,
          ...(instruction.messageKey ? { messageKey: instruction.messageKey } : {}),
          ...(instruction.choiceKey ? { choiceKey: instruction.choiceKey } : {}),
        })),
        diagnostics: program.diagnostics,
      };
    }
  }

  await mkdir(path.dirname(path.resolve(options.out)), { recursive: true });
  await writeFile(
    path.resolve(options.out),
    JSON.stringify({ generator: "fgo-reader-catalog", version: 1, scripts }, null, 2),
    "utf8",
  );
  for (const scriptId of options.scripts) {
    const cn = scripts[scriptId].CN;
    const jp = scripts[scriptId].JP;
    console.log(`${scriptId}: CN ${cn.messageCount} messages/${cn.instructionsCount} instructions, JP ${jp.messageCount} messages/${jp.instructionsCount} instructions`);
  }
  console.log(`catalog=${path.resolve(options.out)}`);
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
