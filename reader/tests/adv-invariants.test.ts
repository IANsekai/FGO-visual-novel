import assert from "node:assert/strict";
import { compileFgoScript } from "../src/lib/scriptParser";
import { Stage } from "../src/adv/stage";
import { TweenService } from "../src/adv/tween";
import { executeStageCommand, type CommandContext } from "../src/adv/commands";

function context(stage: Stage, tweens: TweenService): CommandContext {
  return {
    stage,
    tweens,
    masterGender: "male",
    fastForward: false,
    reduceMotion: false,
    aspectRatio: 16 / 9,
    emitAudio: () => {},
    onUnhandled: () => {},
    diagnose: () => {},
    requestWait: () => {},
    retryNextFrame: () => {},
  };
}

function run(source: string) {
  const program = compileFgoScript(source, "regression");
  const stage = new Stage();
  const tweens = new TweenService();
  const ctx = context(stage, tweens);
  for (const instruction of program.instructions) {
    if (instruction.tag.startsWith("$") || instruction.tag === "wait") continue;
    executeStageCommand(instruction, ctx);
  }
  return { stage, tweens };
}

function dispatch(stage: Stage, tweens: TweenService, source: string) {
  const program = compileFgoScript(source, "regression-command");
  const ctx = context(stage, tweens);
  for (const instruction of program.instructions) {
    if (instruction.tag.startsWith("$") || instruction.tag === "wait") continue;
    executeStageCommand(instruction, ctx);
  }
}

function subGroups(stage: Stage) {
  return Object.fromEntries(
    ["#A", "#B", "#C", "#D"].map((key) => [key, stage.subLayer(key)]),
  );
}

// RenderCameraSubQuit stops every sub-camera, clears visibility/alpha and
// cancels pending fades. A later Start must not revive a quit layer.
{
  const { stage, tweens } = run("[subCameraOn 4]\n[subRenderFadein #C 1]\n");
  assert.equal(stage.subLayer("#C").visible, true);
  tweens.update(0.5);
  assert.ok(Math.abs(stage.subLayer("#C").alpha - 0.5) < 1e-6);
  dispatch(stage, tweens, "[subCameraOff]\n");
  for (const [key, group] of Object.entries(subGroups(stage))) {
    assert.equal(group.cameraEnabled, false, `${key} cameraEnabled after Off`);
    assert.equal(group.visible, false, `${key} visible after Off`);
    assert.equal(group.alpha, 0, `${key} alpha after Off`);
    assert.equal(tweens.isActive(`sub:${key}:alpha`), false, `${key} fade tween after Off`);
  }
  tweens.update(2);
  assert.equal(stage.subLayer("#C").visible, false, "pending fade must not revive #C");
  assert.equal(stage.subLayer("#C").alpha, 0, "pending fade must not restore #C alpha");
}

// On only changes the render window. Faded state is owned by explicit fades.
{
  const { stage } = run(
    "[subCameraOn 4]\n[subRenderFadein #A 0]\n[subRenderFadein #B 0]\n[subRenderFadein #C 0]\n[subRenderFadein #D 0]\n[subCameraOn 2]\n",
  );
  const groups = subGroups(stage);
  assert.equal(groups["#A"].cameraEnabled, true);
  assert.equal(groups["#B"].cameraEnabled, true);
  assert.equal(groups["#C"].cameraEnabled, false);
  assert.equal(groups["#D"].cameraEnabled, false);
  assert.equal(groups["#C"].visible, true, "On 2 changes the render window, not the faded state");
}

// An Off that interrupts a fade-out still leaves the group hidden.
{
  const { stage, tweens } = run("[subCameraOn 4]\n[subRenderFadein #A 0]\n[subRenderFadeout #A 1]\n");
  dispatch(stage, tweens, "[subCameraOff]\n");
  tweens.update(2);
  assert.equal(stage.subLayer("#A").visible, false);
  assert.equal(stage.subLayer("#A").alpha, 0);
  assert.equal(stage.subLayer("#A").cameraEnabled, false);
}

// HTMLMediaElement.volume rejects values outside [0, 1]. Script BGM levels
// above 1 must be capped before they reach the audio hook.
{
  const high = run("[bgm BGM_TEST 1.5]\n").stage;
  assert.equal(high.audio.bgm, "BGM_TEST");
  assert.equal(high.audio.bgmVolume, 1, "BGM volume above 1 must be clamped");
  const low = run("[bgm BGM_TEST -1]\n").stage;
  assert.equal(low.audio.bgmVolume, 0, "BGM volume below 0 must be clamped");
}

console.log(
  "ADV invariants passed: sub-camera lifecycle, fade cancellation, render-window count, and BGM volume clamping",
);
