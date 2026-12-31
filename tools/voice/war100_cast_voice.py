#!/usr/bin/env python3
"""Add the selected Cu Caster voice and the official Fou calls to Fuyuki.

The game's offline voice layer is a per-script index plus audio files.  This
tool does not change the reader or the existing Mash files:

* Cu Caster (asset 5021001) is synthesized from the selected GPT e2 + SoVITS
  e2 weights into the normal VoiceManager layout.
* Fou uses the official Atlas event 80586 call pool.  There is no per-line
  Fuyuki Fou audio, so the calls are mapped to the Fuyuki lines by the
  emotion tags prepared in the voice-training project.  The official pool has
  no angry clip, so the single low-confidence angry line is left silent.
* Existing Mash entries (and any other model entries) are preserved.

The FGO_Reader compiler is used for dialogue ordinals and CN hashes, so the
index stays byte-compatible with the runtime lookup contract.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable


REPO_ROOT = Path(__file__).resolve().parents[2]
CATALOG_SCRIPT = REPO_ROOT / "scripts" / "voice" / "reader-catalog.mjs"
DEFAULT_DATA_DIR = Path(r"D:\fgo\fgo-vn-mainline-resources")
DEFAULT_REPO_DATA_DIR = REPO_ROOT / "data"
DEFAULT_VOICE_ROOT = Path(r"D:\fgo\voice-training")
DEFAULT_CAST_JSON = (
    DEFAULT_VOICE_ROOT / "characters" / "fuyuki_cast" / "cast.json"
)
DEFAULT_FOU_LINES = (
    DEFAULT_VOICE_ROOT / "characters" / "fou" / "fuyuki_fou_lines.json"
)
DEFAULT_FOU_MAP = (
    DEFAULT_VOICE_ROOT / "characters" / "fou" / "fou_sfx_map.json"
)
DEFAULT_FOU_ROOT = DEFAULT_VOICE_ROOT / "characters" / "fou"
DEFAULT_JP_SOURCE = (
    DEFAULT_VOICE_ROOT
    / "characters"
    / "fuyuki_cast"
    / "raw"
    / "jp_scripts"
)
DEFAULT_CU_CONFIG = (
    DEFAULT_VOICE_ROOT
    / "characters"
    / "cu_chulainn_caster"
    / "compare"
    / "cu_e2"
    / "voice_config.json"
)
DEFAULT_BATCH_TTS = DEFAULT_VOICE_ROOT / "pipeline" / "batch_tts.py"

CU_MODEL_ID = "cu_chulainn_caster"
CU_ASSET_ID = "5021001"
FOU_MODEL_ID = "fou_official"
FOU_POOL_DIR = "fou_official_pool"

# Official event 80586 clips, assigned by the Fuyuki emotion tag.  There are
# only four happy clips, so they are deliberately reused; every assignment
# below keeps the same category as the line (except the skipped angry line).
FOU_ASSIGNMENTS: dict[int, str] = {
    1: "event80586_fou_0_C140",
    2: "event80586_fou_0_C110",
    3: "event80586_fou_0_C130",
    4: "event80586_fou_0_C020",
    5: "event80586_fou_0_C030",
    6: "event80586_fou_0_C160",
    7: "event80586_fou_0_C120",
    8: "event80586_fou_0_C040",
    9: "event80586_fou_0_C040",
    10: "event80586_fou_0_C040",
    11: "event80586_fou_0_C110",
    12: "event80586_fou_0_C010",
    13: "event80586_fou_0_C040",
    14: "event80586_fou_0_C030",
    15: "event80586_fou_0_C130",
    16: "event80586_fou_0_C030",
    17: "event80586_fou_0_C110",
    18: "event80586_fou_0_C030",
    19: "event80586_fou_0_C040",
    21: "event80586_fou_0_C130",
    22: "event80586_fou_0_C040",
    23: "event80586_fou_0_C110",
}

# The official pool has no angry clip.  Do not relabel a happy/curious clip as
# angry.  This one low-confidence line intentionally stays silent.
FOU_SKIPPED: dict[int, str] = {
    20: "official event 80586 pool has no angry clip (prelabel=angry, low confidence)",
}

GENDER_TAG_RE = re.compile(r"\[&([^\[\]]+)\]")
HASH_TAG_RE = re.compile(r"\[#([^\[\]]+)\]")

REQUIRED_ENTRY_KEYS = (
    "scriptId",
    "dialogueIndex",
    "cnHash",
    "assetId",
    "modelId",
    "voiceKey",
    "audioRelPath",
    "durationSec",
)


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


def read_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8-sig") as handle:
        return json.load(handle)


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def write_jsonl(path: Path, lines: Iterable[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for line in lines:
            handle.write(json.dumps(line, ensure_ascii=False) + "\n")


def normalize_text(value: str) -> str:
    value = unicodedata.normalize("NFC", value or "")
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    return value.strip()


def cn_hash(value: str) -> str:
    return hashlib.sha1(normalize_text(value).encode("utf-8")).hexdigest()


def preprocess_japanese(raw: str) -> str:
    """Resolve branches that the cleaner in batch_tts.py does not resolve.

    The client opens scripts with masterGender=male.  The production cleaner
    strips all bracketed tags, which would silently drop `[&male:female]` and
    the no-reading emphasis form `[#text]`.  Resolve those before the generic
    cleaner sees the line.  Ruby with a reading uses the kanji surface,
    matching the configured ruby_mode="kanji".
    """
    text = GENDER_TAG_RE.sub(lambda match: match.group(1).split(":")[0], raw or "")

    def replace_hash(match: re.Match[str]) -> str:
        content = match.group(1)
        if ":" in content:
            return content.split(":", 1)[0]
        return content

    return HASH_TAG_RE.sub(replace_hash, text)


def jp_raw_text(script: dict[str, Any], message: dict[str, Any]) -> str:
    key = message.get("key")
    parts = [
        str(instruction.get("raw", ""))
        for instruction in script.get("instructions", [])
        if instruction.get("tag") == "$message" and instruction.get("messageKey") == key
    ]
    if not parts:
        raise RuntimeError(
            f"script {script.get('scriptId')} dialogue {message.get('dialogueIndex')} "
            "has no $message instruction"
        )
    return "".join(parts)


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phase", choices=("prepare", "synthesize", "index", "verify", "all"), default="all")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--repo-data-dir", type=Path, default=DEFAULT_REPO_DATA_DIR)
    parser.add_argument("--work-dir", type=Path, default=None)
    parser.add_argument("--cast-json", type=Path, default=DEFAULT_CAST_JSON)
    parser.add_argument("--fou-lines", type=Path, default=DEFAULT_FOU_LINES)
    parser.add_argument("--fou-map", type=Path, default=DEFAULT_FOU_MAP)
    parser.add_argument("--fou-root", type=Path, default=DEFAULT_FOU_ROOT)
    parser.add_argument("--jp-source", type=Path, default=DEFAULT_JP_SOURCE)
    parser.add_argument("--cu-config", type=Path, default=DEFAULT_CU_CONFIG)
    parser.add_argument("--batch-tts", type=Path, default=DEFAULT_BATCH_TTS)
    parser.add_argument("--python", default=sys.executable, help="Python used for batch_tts.py")
    parser.add_argument("--force-tts", action="store_true")
    parser.add_argument("--keep-wav", action="store_true")
    parser.add_argument("--no-mirror", action="store_true")
    return parser.parse_args(argv)


def ensure_paths(args: argparse.Namespace) -> None:
    args.data_dir = args.data_dir.resolve()
    args.repo_data_dir = args.repo_data_dir.resolve()
    args.work_dir = (args.work_dir or (args.data_dir / "voice_build" / "war100_cast")).resolve()
    args.work_dir.mkdir(parents=True, exist_ok=True)
    for label, path in (
        ("data dir", args.data_dir),
        ("CN scripts", args.data_dir / "scripts"),
        ("cast", args.cast_json),
        ("Fou lines", args.fou_lines),
        ("Fou map", args.fou_map),
        ("Fou root", args.fou_root),
        ("JP source", args.jp_source),
        ("Cu config", args.cu_config),
        ("batch TTS", args.batch_tts),
    ):
        if not path.exists():
            raise FileNotFoundError(f"{label} not found: {path}")


def load_sources(args: argparse.Namespace) -> tuple[dict[str, Any], dict[str, Any], list[dict[str, Any]], dict[str, Any]]:
    cast = read_json(args.cast_json)
    fou_lines = read_json(args.fou_lines)
    fou_map = read_json(args.fou_map)
    cu_config = read_json(args.cu_config)
    return cast, fou_lines, fou_map, cu_config


def run_catalog_build(args: argparse.Namespace, script_ids: list[str]) -> Path:
    node = shutil.which("node") or shutil.which("node.cmd")
    if not node:
        raise RuntimeError("node is required to extract the FGO_Reader dialogue catalog")
    catalog_path = args.work_dir / "catalog.json"
    command = [
        node,
        str(CATALOG_SCRIPT),
        "--cn-dir",
        str(args.data_dir / "scripts"),
        "--jp-dir",
        str(args.jp_source),
        "--out",
        str(catalog_path),
        *script_ids,
    ]
    print(f"[catalog] {len(script_ids)} scripts -> {catalog_path}", flush=True)
    result = subprocess.run(
        command,
        cwd=str(REPO_ROOT),
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if result.returncode != 0 or not catalog_path.is_file():
        raise RuntimeError(f"reader-catalog.mjs failed with exit code {result.returncode}")
    return catalog_path


def prepare(args: argparse.Namespace) -> dict[str, Any]:
    cast, fou_lines, fou_map, cu_config = load_sources(args)
    script_ids = [str(item["script_id"]) for item in cast["scripts"]]
    catalog_path = run_catalog_build(args, script_ids)
    catalog = read_json(catalog_path)
    scripts = catalog["scripts"]

    clips: dict[str, dict[str, Any]] = {}
    for category, items in fou_map["categories"].items():
        for clip in items:
            clip_id = str(clip["clip_id"])
            if clip_id in clips:
                raise RuntimeError(f"duplicate Fou clip id: {clip_id}")
            clips[clip_id] = {**clip, "category_from_pool": category}

    cu_plan: list[dict[str, Any]] = []
    for message in cast["messages"]:
        if str(message.get("asset_id_cn")) != CU_ASSET_ID:
            continue
        script_id = str(message["script_id"])
        dialogue_index = int(message["dialogue_index"])
        cn_messages = scripts[script_id]["CN"]["messages"]
        jp_script = scripts[script_id]["JP"]
        jp_messages = jp_script["messages"]
        if not (1 <= dialogue_index <= len(cn_messages)) or not (1 <= dialogue_index <= len(jp_messages)):
            raise RuntimeError(
                f"Cu line out of range: {script_id} dialogue {dialogue_index} "
                f"(CN {len(cn_messages)}, JP {len(jp_messages)})"
            )
        cn_message = cn_messages[dialogue_index - 1]
        jp_message = jp_messages[dialogue_index - 1]
        if int(cn_message["dialogueIndex"]) != dialogue_index or int(jp_message["dialogueIndex"]) != dialogue_index:
            raise RuntimeError(f"dialogue ordinal mismatch at {script_id} {dialogue_index}")
        raw_jp = jp_raw_text(jp_script, jp_message)
        if not raw_jp.strip():
            raise RuntimeError(f"empty Cu raw JP text at {script_id} dialogue {dialogue_index}")
        processed_jp = preprocess_japanese(raw_jp)
        cu_plan.append(
            {
                "line_id": f"JP_{script_id}_{dialogue_index:03d}",
                "script_id": script_id,
                "dialogue_index": dialogue_index,
                "asset_id": CU_ASSET_ID,
                "speaker_cn": message.get("speaker_cn", ""),
                "text_cn": cn_message["text"],
                "text_jp": processed_jp,
                "text_jp_raw": raw_jp,
                "text_jp_catalog": jp_message["text"],
                "source_asset": "fuyuki_cast asset 5021001",
            }
        )
    if len(cu_plan) != 100:
        raise RuntimeError(f"expected 100 Cu Fuyuki lines, got {len(cu_plan)}")

    fou_plan: list[dict[str, Any]] = []
    fou_skipped: list[dict[str, Any]] = []
    for line in fou_lines:
        line_index = int(line["index"])
        script_id = str(line["script_id"])
        dialogue_index = int(line["dialogue_index"])
        cn_messages = scripts[script_id]["CN"]["messages"]
        jp_messages = scripts[script_id]["JP"]["messages"]
        if not (1 <= dialogue_index <= len(cn_messages)) or not (1 <= dialogue_index <= len(jp_messages)):
            raise RuntimeError(
                f"Fou line out of range: {script_id} dialogue {dialogue_index} "
                f"(CN {len(cn_messages)}, JP {len(jp_messages)})"
            )
        cn_message = cn_messages[dialogue_index - 1]
        jp_message = jp_messages[dialogue_index - 1]
        base = {
            "fuyuki_index": line_index,
            "script_id": script_id,
            "dialogue_index": dialogue_index,
            "asset_id": str(line["source_asset_cn"]),
            "speaker_cn": line.get("speaker_cn", ""),
            "text_cn": cn_message["text"],
            "text_jp": jp_message["text"],
            "prelabel": line.get("prelabel", ""),
            "prelabel_confidence": line.get("confidence", ""),
            "prelabel_basis": line.get("basis", ""),
        }
        if line_index in FOU_SKIPPED:
            fou_skipped.append({**base, "reason": FOU_SKIPPED[line_index]})
            continue
        clip_id = FOU_ASSIGNMENTS.get(line_index)
        if not clip_id:
            raise RuntimeError(f"Fou line {line_index} has no mapping")
        clip = clips.get(clip_id)
        if not clip:
            raise RuntimeError(f"Fou clip missing from map: {clip_id}")
        if clip["category_from_pool"] != base["prelabel"]:
            raise RuntimeError(
                f"Fou line {line_index} category {base['prelabel']} does not match "
                f"clip {clip_id} category {clip['category_from_pool']}"
            )
        normalized_jp = normalize_text(jp_message["text"])
        voice_key = hashlib.sha1(
            f"{FOU_MODEL_ID}|{clip_id}|{normalized_jp}".encode("utf-8")
        ).hexdigest()[:12]
        source_audio = args.fou_root / str(clip["file"])
        if not source_audio.is_file():
            raise FileNotFoundError(source_audio)
        fou_plan.append(
            {
                **base,
                "model_id": FOU_MODEL_ID,
                "clip_id": clip_id,
                "clip_category": clip["category_from_pool"],
                "clip_confidence": clip.get("confidence", ""),
                "clip_line_name": clip.get("line_name", ""),
                "clip_call_text": clip.get("call_text", ""),
                "clip_translation": clip.get("translation", ""),
                "mapping_basis": (
                    f"prelabel={base['prelabel']}; "
                    f"official clip category={clip['category_from_pool']}"
                ),
                "voice_key": voice_key,
                "source_audio": str(source_audio),
                "audio_rel_path": f"assets/Voice/{FOU_MODEL_ID}/{voice_key}.opus",
                "duration_sec": float(clip.get("duration_sec") or 0.0),
            }
        )

    official_pool = []
    for clip_id, clip in sorted(clips.items()):
        source_audio = args.fou_root / str(clip["file"])
        if not source_audio.is_file():
            raise FileNotFoundError(source_audio)
        official_pool.append(
            {
                "clip_id": clip_id,
                "category": clip["category_from_pool"],
                "confidence": clip.get("confidence", ""),
                "duration_sec": float(clip.get("duration_sec") or 0.0),
                "file_name": source_audio.name,
                "line_name": clip.get("line_name", ""),
                "call_text": clip.get("call_text", ""),
                "translation": clip.get("translation", ""),
                "source": "Atlas JP event 80586 (svtId 9800200)",
            }
        )
    if len(official_pool) != 16:
        raise RuntimeError(f"expected 16 official Fou calls, got {len(official_pool)}")

    write_jsonl(
        args.work_dir / "cu_input.jsonl",
        [
            {
                "line_id": item["line_id"],
                "script_id": item["script_id"],
                "text_jp": item["text_jp"],
                "text_cn": item["text_cn"],
            }
            for item in cu_plan
        ],
    )
    write_json(args.work_dir / "cu_plan.json", cu_plan)
    write_json(args.work_dir / "fou_plan.json", fou_plan)
    write_json(args.work_dir / "fou_skipped.json", fou_skipped)
    write_json(args.work_dir / "fou_official_pool.json", official_pool)
    summary = {
        "generated_at": now_iso(),
        "cast_json": str(args.cast_json),
        "catalog": str(catalog_path),
        "scripts": len(scripts),
        "cn_messages": sum(int(scripts[sid]["CN"]["messageCount"]) for sid in scripts),
        "jp_messages": sum(int(scripts[sid]["JP"]["messageCount"]) for sid in scripts),
        "cu_lines": len(cu_plan),
        "cu_model_id": CU_MODEL_ID,
        "cu_config": str(args.cu_config),
        "fou_mapped_lines": len(fou_plan),
        "fou_skipped_lines": len(fou_skipped),
        "fou_pool_clips": len(official_pool),
        "fou_skip_reasons": {str(item["fuyuki_index"]): item["reason"] for item in fou_skipped},
    }
    write_json(args.work_dir / "prepare_summary.json", summary)
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    return summary


def _environment(cu_config: dict[str, Any]) -> dict[str, str]:
    env = os.environ.copy()
    for key in list(env):
        if key.upper() in {"HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY"}:
            env.pop(key, None)
    env["NO_PROXY"] = "localhost,127.0.0.1"
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONUTF8"] = "1"
    runtime_root = Path(str(cu_config.get("runtime_root") or ""))
    if runtime_root.is_dir():
        env["PATH"] = str(runtime_root) + os.pathsep + env.get("PATH", "")
    return env


def _run_batch_tts(args: argparse.Namespace, cu_config: dict[str, Any]) -> None:
    input_path = args.work_dir / "cu_input.jsonl"
    if not input_path.is_file():
        raise FileNotFoundError(input_path)
    output_dir = args.work_dir / "cu_audio"
    output_dir.mkdir(parents=True, exist_ok=True)
    command = [
        args.python,
        str(args.batch_tts),
        "--config",
        str(args.cu_config),
        "--input",
        str(input_path),
        "--output-dir",
        str(output_dir),
    ]
    if args.force_tts:
        command.append("--force")
    if args.keep_wav:
        command.append("--keep-wav")
    print(f"[tts] {len(read_json(args.work_dir / 'cu_plan.json'))} Cu lines", flush=True)
    print(" ".join(command), flush=True)
    result = subprocess.run(
        command,
        cwd=str(args.work_dir),
        env=_environment(cu_config),
        check=False,
    )
    if result.returncode != 0:
        manifest = output_dir / "voice_manifest.json"
        raise RuntimeError(
            f"Cu batch TTS failed with exit code {result.returncode}; manifest={manifest}"
        )


def synthesize(args: argparse.Namespace) -> dict[str, Any]:
    cast, fou_lines, fou_map, cu_config = load_sources(args)
    cu_plan = read_json(args.work_dir / "cu_plan.json")
    if not isinstance(cu_plan, list) or len(cu_plan) != 100:
        raise RuntimeError("cu_plan.json is missing or not a 100-line plan; run --phase prepare first")
    _run_batch_tts(args, cu_config)
    manifest = read_json(args.work_dir / "cu_audio" / "voice_manifest.json")
    by_line = {str(entry.get("line_id")): entry for entry in manifest.get("entries", [])}
    errors: list[str] = []
    for item in cu_plan:
        entry = by_line.get(item["line_id"])
        if not entry:
            errors.append(f"no manifest entry for {item['line_id']}")
            continue
        if entry.get("error"):
            errors.append(f"{item['line_id']}: {entry['error']}")
            continue
        output_path = Path(str(entry.get("output_path") or ""))
        if not output_path.is_file():
            errors.append(f"{item['line_id']}: missing audio {output_path}")
            continue
        item.update(
            {
                "voice_key": entry["voice_key"],
                "output_path": str(output_path),
                "relative_path": entry["relative_path"],
                "duration_sec": entry.get("duration_sec"),
                "seed_used": entry.get("seed_used"),
                "qa_pass": bool(entry.get("qa_pass")),
                "needs_review": bool(entry.get("needs_review")),
                "review_reasons": entry.get("review_reasons", []),
                "attempts": len(entry.get("attempts", [])),
            }
        )
    if errors:
        raise RuntimeError("Cu TTS output is incomplete:\n" + "\n".join(errors))
    write_json(args.work_dir / "cu_plan.json", cu_plan)
    flagged = [item for item in cu_plan if item.get("needs_review")]
    summary = {
        "generated_at": now_iso(),
        "entries": len(cu_plan),
        "qa_pass": sum(1 for item in cu_plan if item.get("qa_pass")),
        "needs_review": len(flagged),
        "seed_counts": dict(Counter(str(item.get("seed_used")) for item in cu_plan)),
        "flagged_lines": [
            {
                "line_id": item["line_id"],
                "reasons": item.get("review_reasons", []),
            }
            for item in flagged
        ],
        "manifest": str(args.work_dir / "cu_audio" / "voice_manifest.json"),
    }
    write_json(args.work_dir / "synthesize_summary.json", summary)
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    return summary


def _entry(script_id: str, dialogue_index: int, cn_text: str, asset_id: str, model_id: str, voice_key: str, audio_rel_path: str, duration: float) -> dict[str, Any]:
    return {
        "scriptId": script_id,
        "dialogueIndex": int(dialogue_index),
        "cnHash": cn_hash(cn_text),
        "assetId": str(asset_id),
        "modelId": model_id,
        "voiceKey": voice_key,
        "audioRelPath": audio_rel_path,
        "durationSec": round(float(duration), 4),
    }


def load_existing_index(index_path: Path) -> dict[str, Any] | None:
    if not index_path.is_file():
        return None
    return read_json(index_path)


def index(args: argparse.Namespace) -> dict[str, Any]:
    cast, fou_lines, fou_map, cu_config = load_sources(args)
    cu_plan = read_json(args.work_dir / "cu_plan.json")
    fou_plan = read_json(args.work_dir / "fou_plan.json")
    fou_skipped = read_json(args.work_dir / "fou_skipped.json")
    official_pool = read_json(args.work_dir / "fou_official_pool.json")
    catalog = read_json(args.work_dir / "catalog.json")
    if len(cu_plan) != 100 or len(fou_plan) != 22 or len(fou_skipped) != 1:
        raise RuntimeError(
            f"unexpected plan counts: Cu={len(cu_plan)}, Fou={len(fou_plan)}, skipped={len(fou_skipped)}"
        )
    if any(not item.get("output_path") for item in cu_plan):
        raise RuntimeError("Cu plan has no synthesized audio; run --phase synthesize first")

    data_voice = args.data_dir / "assets" / "Voice"
    index_dir = data_voice / "index"
    index_dir.mkdir(parents=True, exist_ok=True)
    before_dir = args.work_dir / "index_before"
    before_dir.mkdir(parents=True, exist_ok=True)
    scripts = [str(item["script_id"]) for item in cast["scripts"]]
    for script_id in scripts:
        source = index_dir / f"{script_id}.json"
        if source.is_file():
            shutil.copy2(source, before_dir / source.name)

    # Copy the Cu audio.
    cu_audio_dir = data_voice / CU_MODEL_ID
    cu_audio_dir.mkdir(parents=True, exist_ok=True)
    for item in cu_plan:
        destination = cu_audio_dir / f"{item['voice_key']}.opus"
        shutil.copy2(item["output_path"], destination)
        item["destination_audio"] = str(destination)

    # Copy the mapped Fou audio and the full official pool.
    fou_audio_dir = data_voice / FOU_MODEL_ID
    fou_audio_dir.mkdir(parents=True, exist_ok=True)
    for item in fou_plan:
        source = Path(item["source_audio"])
        destination = fou_audio_dir / f"{item['voice_key']}.opus"
        shutil.copy2(source, destination)
        item["destination_audio"] = str(destination)
    pool_dir = data_voice / FOU_POOL_DIR
    pool_dir.mkdir(parents=True, exist_ok=True)
    for clip in official_pool:
        source = args.fou_root / "sfx" / clip["file_name"]
        if not source.is_file():
            raise FileNotFoundError(source)
        shutil.copy2(source, pool_dir / clip["file_name"])
    write_json(pool_dir / "official_pool.json", official_pool)

    # Group desired entries.
    desired: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in cu_plan:
        desired[item["script_id"]].append(
            _entry(
                item["script_id"],
                item["dialogue_index"],
                item["text_cn"],
                item["asset_id"],
                CU_MODEL_ID,
                item["voice_key"],
                f"assets/Voice/{CU_MODEL_ID}/{item['voice_key']}.opus",
                item["duration_sec"],
            )
        )
    for item in fou_plan:
        desired[item["script_id"]].append(
            _entry(
                item["script_id"],
                item["dialogue_index"],
                item["text_cn"],
                item["asset_id"],
                FOU_MODEL_ID,
                item["voice_key"],
                item["audio_rel_path"],
                item["duration_sec"],
            )
        )

    target_models = {CU_MODEL_ID, FOU_MODEL_ID}
    written: dict[str, Any] = {}
    for script_id in scripts:
        index_path = index_dir / f"{script_id}.json"
        existing = load_existing_index(index_path)
        existing_entries = list(existing.get("entries", [])) if existing else []
        preserved = [
            entry for entry in existing_entries
            if str(entry.get("modelId")) not in target_models
        ]
        found = preserved + sorted(
            desired.get(script_id, []), key=lambda entry: int(entry["dialogueIndex"])
        )
        if not found and existing is None:
            continue
        seen: dict[int, dict[str, Any]] = {}
        for entry in found:
            ordinal = int(entry.get("dialogueIndex", 0))
            if ordinal in seen:
                raise RuntimeError(
                    f"duplicate dialogueIndex {ordinal} in {script_id}: "
                    f"{seen[ordinal].get('modelId')} and {entry.get('modelId')}"
                )
            seen[ordinal] = entry
        models = sorted({str(entry.get("modelId")) for entry in found})
        top_model = models[0] if len(models) == 1 else "fuyuki_cast"
        output = {
            "version": 1,
            "scriptId": script_id,
            "modelId": top_model,
            "entries": sorted(found, key=lambda entry: int(entry["dialogueIndex"])),
        }
        tmp = index_path.with_suffix(index_path.suffix + ".tmp")
        tmp.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        os.replace(tmp, index_path)
        written[script_id] = {
            "entries": len(output["entries"]),
            "cu": sum(1 for e in output["entries"] if e.get("modelId") == CU_MODEL_ID),
            "fou": sum(1 for e in output["entries"] if e.get("modelId") == FOU_MODEL_ID),
            "preserved": len(preserved),
            "modelId": top_model,
        }

    manifest = {
        "schema_version": 1,
        "generated_at": now_iso(),
        "scope": "war_100 main story (31 scripts)",
        "character_models": {
            CU_MODEL_ID: {
                "display": "库·丘林（Caster）",
                "selection": "GPT e2 + SoVITS e2, reference default_1",
                "gpt_weights": cu_config.get("gpt_weights"),
                "sovits_weights": cu_config.get("sovits_weights"),
                "asset_id": CU_ASSET_ID,
                "line_count": len(cu_plan),
            },
            FOU_MODEL_ID: {
                "display": "芙芙",
                "source": "Atlas JP event 80586 official call pool",
                "line_count": len(fou_plan),
                "skipped_line_count": len(fou_skipped),
                "skipped": [
                    {
                        "fuyuki_index": item["fuyuki_index"],
                        "script_id": item["script_id"],
                        "dialogue_index": item["dialogue_index"],
                        "reason": item["reason"],
                    }
                    for item in fou_skipped
                ],
                "note": "Official calls are mapped by emotion tag; they are not per-line Fuyuki performances.",
            },
        },
        "scripts": written,
        "totals": {
            "scripts": len(written),
            "cu_lines": sum(item["cu"] for item in written.values()),
            "fou_lines": sum(item["fou"] for item in written.values()),
            "preserved_entries": sum(item["preserved"] for item in written.values()),
            "total_entries": sum(item["entries"] for item in written.values()),
        },
        "cu_qa": {
            "qa_pass": sum(1 for item in cu_plan if item.get("qa_pass")),
            "needs_review": sum(1 for item in cu_plan if item.get("needs_review")),
            "flagged": [
                {"line_id": item["line_id"], "reasons": item.get("review_reasons", [])}
                for item in cu_plan if item.get("needs_review")
            ],
        },
        "fou_mapping": [
            {
                "fuyuki_index": item["fuyuki_index"],
                "script_id": item["script_id"],
                "dialogue_index": item["dialogue_index"],
                "prelabel": item["prelabel"],
                "clip_id": item["clip_id"],
                "clip_category": item["clip_category"],
                "mapping_basis": item["mapping_basis"],
            }
            for item in fou_plan
        ],
        "catalog": str(args.work_dir / "catalog.json"),
    }
    write_json(args.data_dir / "voice_manifest_cast.json", manifest)
    write_json(args.data_dir / "voice_manifest_cast_summary.json", manifest["totals"])
    review_lines = [
        "# Cu Caster Fuyuki QA review list",
        "",
        f"- generated_at: {now_iso()}",
        f"- entries: {len(cu_plan)}",
        f"- needs_review: {sum(1 for item in cu_plan if item.get('needs_review'))}",
        "",
    ]
    for item in cu_plan:
        if item.get("needs_review"):
            review_lines += [
                f"## {item['line_id']}",
                "",
                f"- script_id: `{item['script_id']}`",
                f"- dialogue_index: {item['dialogue_index']}",
                f"- voice_key: `{item['voice_key']}`",
                f"- seed_used: {item.get('seed_used')}",
                f"- reasons: {', '.join(item.get('review_reasons', []))}",
                f"- text_jp: {item['text_jp']}",
                "",
            ]
    (args.data_dir / "review_list_cast.md").write_text("\n".join(review_lines) + "\n", encoding="utf-8")
    write_json(args.work_dir / "index_summary.json", {"generated_at": now_iso(), "scripts": written, "totals": manifest["totals"]})
    print(json.dumps(manifest["totals"], ensure_ascii=False, indent=2), flush=True)
    return manifest


def validate_entry(entry: dict[str, Any], script_id: str, catalog_script: dict[str, Any]) -> list[str]:
    reasons: list[str] = []
    for key in REQUIRED_ENTRY_KEYS:
        if key not in entry:
            reasons.append(f"missing key {key}")
    if entry.get("scriptId") != script_id:
        reasons.append("scriptId mismatch")
    ordinal = entry.get("dialogueIndex")
    if not isinstance(ordinal, int) or ordinal <= 0:
        reasons.append("invalid dialogueIndex")
        return reasons
    cn_messages = catalog_script["CN"]["messages"]
    if ordinal > len(cn_messages):
        reasons.append(f"dialogueIndex {ordinal} beyond {len(cn_messages)} CN messages")
        return reasons
    expected_hash = cn_hash(cn_messages[ordinal - 1]["text"])
    if entry.get("cnHash") != expected_hash:
        reasons.append("cnHash mismatch")
    if any(token in str(entry.get("audioRelPath", "")) for token in ("\\", "..")):
        reasons.append("unsafe audioRelPath")
    if not re.fullmatch(r"assets/Voice/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+\.opus", str(entry.get("audioRelPath", ""))):
        reasons.append("audioRelPath contract mismatch")
    return reasons


def verify(args: argparse.Namespace) -> dict[str, Any]:
    cast, fou_lines, fou_map, cu_config = load_sources(args)
    catalog = read_json(args.work_dir / "catalog.json")
    scripts = catalog["scripts"]
    cu_plan = read_json(args.work_dir / "cu_plan.json")
    fou_plan = read_json(args.work_dir / "fou_plan.json")
    expected_voice_scripts = {
        str(item["script_id"]) for item in cu_plan
    } | {str(item["script_id"]) for item in fou_plan}
    before_dir = args.work_dir / "index_before"
    before_scripts = {path.stem for path in before_dir.glob("*.json")}
    index_dir = args.data_dir / "assets" / "Voice" / "index"
    problems: list[str] = []
    entries_total = 0
    cu_total = 0
    fou_total = 0
    per_script: dict[str, Any] = {}
    for script_id in scripts:
        index_path = index_dir / f"{script_id}.json"
        if not index_path.is_file():
            if script_id in expected_voice_scripts or script_id in before_scripts:
                problems.append(f"{script_id}: index missing")
            else:
                per_script[script_id] = {"entries": 0, "models": {}, "note": "no Cu/Fou/new voice"}
            continue
        index = read_json(index_path)
        if index.get("scriptId") != script_id:
            problems.append(f"{script_id}: top-level scriptId mismatch")
        entries = index.get("entries", [])
        seen: set[int] = set()
        counts = Counter()
        for entry in entries:
            entries_total += 1
            ordinal = entry.get("dialogueIndex")
            if ordinal in seen:
                problems.append(f"{script_id}: duplicate dialogueIndex {ordinal}")
            seen.add(ordinal)
            reasons = validate_entry(entry, script_id, scripts[script_id])
            if reasons:
                problems.append(f"{script_id}/{ordinal}: " + "; ".join(reasons))
            audio = args.data_dir / str(entry.get("audioRelPath", ""))
            if not audio.is_file():
                problems.append(f"{script_id}/{ordinal}: audio missing {audio}")
            model_id = entry.get("modelId")
            counts[str(model_id)] += 1
            if model_id == CU_MODEL_ID:
                cu_total += 1
            if model_id == FOU_MODEL_ID:
                fou_total += 1
        per_script[script_id] = {
            "entries": len(entries),
            "models": dict(counts),
        }
    if cu_total != 100:
        problems.append(f"Cu entries: expected 100, got {cu_total}")
    if fou_total != 22:
        problems.append(f"Fou entries: expected 22, got {fou_total}")
    fou_skipped = read_json(args.work_dir / "fou_skipped.json")
    if len(fou_skipped) != 1:
        problems.append(f"Fou skipped lines: expected 1, got {len(fou_skipped)}")
    # Existing Mash entries must not be lost.  Compare against the captured before state.
    preserved_expected = 0
    preserved_found = 0
    for path in sorted(before_dir.glob("*.json")):
        before = read_json(path)
        after = read_json(index_dir / path.name)
        before_entries = {
            (int(entry["dialogueIndex"]), str(entry.get("modelId")), str(entry.get("voiceKey")))
            for entry in before.get("entries", [])
            if str(entry.get("modelId")) not in {CU_MODEL_ID, FOU_MODEL_ID}
        }
        after_entries = {
            (int(entry["dialogueIndex"]), str(entry.get("modelId")), str(entry.get("voiceKey")))
            for entry in after.get("entries", [])
            if str(entry.get("modelId")) not in {CU_MODEL_ID, FOU_MODEL_ID}
        }
        preserved_expected += len(before_entries)
        preserved_found += len(before_entries & after_entries)
        missing = sorted(before_entries - after_entries)
        if missing:
            problems.append(f"{path.name}: existing entries lost {missing[:5]}")
    result = {
        "verified_at": now_iso(),
        "scripts": len(scripts),
        "entries_total": entries_total,
        "cu_entries": cu_total,
        "fou_entries": fou_total,
        "preserved_entries_expected": preserved_expected,
        "preserved_entries_found": preserved_found,
        "per_script": per_script,
        "problems": problems,
        "status": "OK" if not problems else "FAILED",
    }
    write_json(args.data_dir / "voice_build" / "war100_cast" / "verification.json", result)
    write_json(args.work_dir / "verification.json", result)
    print(json.dumps(result, ensure_ascii=False, indent=2), flush=True)
    if problems:
        raise RuntimeError("voice integration verification failed: " + "; ".join(problems[:10]))
    return result


def mirror(args: argparse.Namespace) -> None:
    if args.no_mirror:
        return
    data_voice = args.data_dir / "assets" / "Voice"
    repo_voice = args.repo_data_dir / "assets" / "Voice"
    index_dir = data_voice / "index"
    repo_index_dir = repo_voice / "index"
    repo_index_dir.mkdir(parents=True, exist_ok=True)
    for script_id in [item["script_id"] for item in read_json(args.cast_json)["scripts"]]:
        source = index_dir / f"{script_id}.json"
        if source.is_file():
            shutil.copy2(source, repo_index_dir / source.name)
    for folder in (CU_MODEL_ID, FOU_MODEL_ID, FOU_POOL_DIR):
        source = data_voice / folder
        if source.is_dir():
            target = repo_voice / folder
            target.mkdir(parents=True, exist_ok=True)
            for file_path in source.iterdir():
                if file_path.is_file():
                    shutil.copy2(file_path, target / file_path.name)
    for name in ("voice_manifest_cast.json", "voice_manifest_cast_summary.json", "review_list_cast.md"):
        source = args.data_dir / name
        if source.is_file():
            shutil.copy2(source, args.repo_data_dir / name)
    print(f"[mirror] indexes/audio -> {args.repo_data_dir / 'assets' / 'Voice'}", flush=True)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv or sys.argv[1:])
    ensure_paths(args)
    if args.phase in ("prepare", "all"):
        prepare(args)
    if args.phase in ("synthesize", "all"):
        synthesize(args)
    if args.phase in ("index", "all"):
        index(args)
    if args.phase in ("verify", "all"):
        verify(args)
    if args.phase in ("index", "all"):
        mirror(args)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
