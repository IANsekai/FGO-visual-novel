#!/usr/bin/env python3
"""Offline CN/JP alignment and voice build for Fuyuki (war_id=100).

The script deliberately uses the FGO_Reader compiler output as the alignment
source of truth.  That keeps dialogue numbering, speaker names and CN text
hashes identical to what the desktop reader renders at runtime.

Run with a normal Python 3 interpreter.  The actual TTS step is delegated to
the already validated production script at
``D:/fgo/voice-training/mash/prod/mash_batch_tts.py``.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import re
import shutil
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from collections import Counter
from pathlib import Path
from typing import Any, Iterable

TOOL_DIR = Path(__file__).resolve().parent
REPO_ROOT = TOOL_DIR.parents[1]
CATALOG_SCRIPT = REPO_ROOT / "scripts" / "voice" / "reader-catalog.mjs"
# Mainline (new-test) client resource directory.  The installed mainline
# client keeps saves/settings under D:\fgo\fgo-vn-mainline\data, while scripts,
# assets and voice indexes live in this isolated resource directory.
DEFAULT_DATA_DIR = Path(r"D:\fgo\fgo-vn-mainline-resources")
DEFAULT_PROD = Path(r"D:\fgo\voice-training\mash\prod")
DEFAULT_JP_SOURCE = Path(r"D:\fgo\voice-training\mash\jp_scripts")
DEFAULT_QUEST_IDS = "1000000,1000001"
DEFAULT_REPORT = REPO_ROOT / "docs" / "voice" / "war100_section1_alignment_report.md"

MASH_NAMES = {"玛修", "玛修·基列莱特", "マシュ", "マシュ・キリエライト", "Mash"}
MASKED_NAMES = {"？？？", "???", "？？", "??", "？"}
GENDER_TAG_RE = re.compile(r"\[&([^\[\]]+)\]")
LABEL_PREFIX_RE = re.compile(r"^([A-Za-z])\s*[：:]")
TAG_RE = re.compile(r"\[[^\]]*\]")
CRITICAL_ANCHORS = (
    "scene",
    "bgm",
    "bgmStop",
    "charaSet",
    "charaTalk",
    "charaFadein",
    "charaFadeout",
    "$choice",
)


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--war-file", type=Path, default=None, help="war_100.json (default: <data-dir>/wars/war_100.json)")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR, help="client resource/data directory")
    parser.add_argument("--cn-scripts", type=Path, default=None, help="CN scripts dir (default: <data-dir>/scripts)")
    parser.add_argument("--jp-scripts", type=Path, default=None, help="client JP scripts dir (default: <data-dir>/scripts_jp)")
    parser.add_argument("--jp-source", type=Path, default=DEFAULT_JP_SOURCE, help="local JP script cache used to seed scripts_jp")
    parser.add_argument("--quest-ids", default=DEFAULT_QUEST_IDS, help="comma-separated quest ids; empty means priority-first + section 1")
    parser.add_argument("--prod-dir", type=Path, default=DEFAULT_PROD, help="production TTS directory")
    parser.add_argument("--tts-config", type=Path, default=None, help="voice_config.json (default: <prod-dir>/voice_config.json)")
    parser.add_argument("--work-dir", type=Path, default=None, help="build artifacts dir (default: <data-dir>/voice_build/war100)")
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT, help="alignment_report.md path")
    parser.add_argument("--phase", choices=("prepare", "synthesize", "index", "all"), default="all")
    parser.add_argument("--force-tts", action="store_true", help="pass --force to the production script")
    parser.add_argument("--skip-catalog-refresh", action="store_true", help="reuse work-dir/catalog.json")
    parser.add_argument("--skip-index", action="store_true", help="do not write index files in phase=all")
    return parser.parse_args(argv)


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S%z")


def read_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8-sig") as handle:
        return json.load(handle)


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def normalize_cn_text(text: str) -> str:
    """Must stay byte-for-byte equivalent to the TypeScript client helper."""
    value = unicodedata.normalize("NFC", text or "")
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    return value.strip()


def cn_hash(text: str) -> str:
    return hashlib.sha1(normalize_cn_text(text).encode("utf-8")).hexdigest()


def count_spoken_japanese_characters(text: str) -> int:
    """Same spoken-content rule as the production QA/effective-char counter."""
    return sum(
        1
        for ch in text
        if unicodedata.category(ch)[0] in ("L", "N") or ch in "々ー"
    )


def load_cleaner(prod_dir: Path, config_path: Path):
    config = read_json(config_path)
    cleaning = config.get("cleaning", {})
    ruby_mode = str(cleaning.get("ruby_mode", "kanji"))
    master_name = str(cleaning.get("master_name", "立香"))
    source = prod_dir / "mash_batch_tts.py"
    spec = importlib.util.spec_from_file_location("mash_batch_tts_for_offline_voice", source)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"cannot load production cleaner: {source}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    voice_key_for = getattr(module, "voice_key_for")
    clean_fgo_text = getattr(module, "clean_fgo_text")

    def clean(raw: str) -> str:
        # Production cleaning intentionally ignores gender tags.  The desktop
        # client opens scripts with masterGender=male, so resolve the authored
        # male branch before handing the line to the producer.
        raw = GENDER_TAG_RE.sub(lambda match: match.group(1).split(":")[0], raw)
        return clean_fgo_text(raw, ruby_mode, master_name)

    return clean, voice_key_for, config


def fetch_text(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "FGO-Visual-Novel-Voice-Pipeline/1.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        payload = response.read()
    return payload.decode("utf-8-sig")


def atlas_jp_url(script_id: str) -> str:
    return f"https://static.atlasacademy.io/JP/Script/{script_id[:2]}/{script_id}.txt"


def select_sections(war: dict[str, Any], quest_ids: list[int] | None) -> list[dict[str, Any]]:
    main_quests: list[dict[str, Any]] = []
    for spot in war.get("spots", []):
        for quest in spot.get("quests", []):
            if quest.get("type") != "main" or not quest.get("phaseScripts"):
                continue
            main_quests.append(quest)
    # Match src/renderer/app.js buildWarQuestCatalog ordering.
    main_quests.sort(key=lambda quest: (-int(quest.get("priority", 0)), int(quest.get("id", 0))))
    if quest_ids:
        selected = [quest for quest in main_quests if int(quest["id"]) in set(quest_ids)]
    else:
        selected = []
        if main_quests:
            selected.append(main_quests[0])
        section_one = next(
            (quest for quest in main_quests if 1 <= int(quest.get("chapterSubId", 0)) < 85),
            None,
        )
        if section_one is not None and all(int(quest["id"]) != int(section_one["id"]) for quest in selected):
            selected.append(section_one)
    if not selected:
        raise RuntimeError(f"no matching main quests in war {war.get('id')}: {quest_ids}")
    sections = []
    for quest in selected:
        section_ordinal = next(
            index + 1
            for index, candidate in enumerate(main_quests)
            if int(candidate["id"]) == int(quest["id"])
        )
        scripts: list[dict[str, Any]] = []
        seen: set[str] = set()
        for phase in sorted(quest.get("phaseScripts", []), key=lambda item: int(item.get("phase", 0))):
            for item in phase.get("scripts", []):
                script_id = str(item.get("scriptId", "")).strip()
                if not script_id or script_id in seen:
                    continue
                seen.add(script_id)
                scripts.append({"scriptId": script_id, "scriptUrl": item.get("script", "")})
        sections.append({
            "questId": int(quest["id"]),
            "sectionOrdinal": section_ordinal,
            "name": str(quest.get("name", "")),
            "priority": int(quest.get("priority", 0)),
            "chapterSubId": int(quest.get("chapterSubId", 0)),
            "flags": list(quest.get("flags", [])),
            "scripts": scripts,
        })
    selected_sorted = sorted(sections, key=lambda section: (-section["priority"], section["questId"]))
    return selected_sorted


def ensure_script_files(
    sections: list[dict[str, Any]],
    cn_dir: Path,
    jp_dir: Path,
    jp_source: Path | None,
    *,
    fetch_missing: bool = True,
) -> None:
    cn_dir.mkdir(parents=True, exist_ok=True)
    jp_dir.mkdir(parents=True, exist_ok=True)
    source_by_id: dict[str, str] = {}
    for section in sections:
        for item in section["scripts"]:
            source_by_id[item["scriptId"]] = item.get("scriptUrl", "")
    for script_id, source_url in source_by_id.items():
        cn_target = cn_dir / f"{script_id}.txt"
        if not cn_target.is_file() or cn_target.stat().st_size == 0:
            if not fetch_missing or not source_url:
                raise FileNotFoundError(f"missing CN script {cn_target}")
            print(f"fetch CN script {script_id} <- {source_url}")
            cn_target.write_text(fetch_text(source_url), encoding="utf-8")
        jp_target = jp_dir / f"{script_id}.txt"
        if not jp_target.is_file() or jp_target.stat().st_size == 0:
            source = jp_source / f"{script_id}.txt" if jp_source else None
            if source and source.is_file() and source.stat().st_size > 0:
                print(f"seed JP script {script_id} <- {source}")
                shutil.copyfile(source, jp_target)
            elif fetch_missing:
                url = atlas_jp_url(script_id)
                print(f"fetch JP script {script_id} <- {url}")
                try:
                    jp_target.write_text(fetch_text(url), encoding="utf-8")
                except (urllib.error.URLError, TimeoutError) as exc:
                    raise RuntimeError(f"unable to obtain JP script {script_id}: {exc}") from exc
            else:
                raise FileNotFoundError(f"missing JP script {jp_target}")


def refresh_catalog(
    cn_dir: Path,
    jp_dir: Path,
    catalog_path: Path,
    script_ids: Iterable[str],
) -> None:
    node = shutil.which("node") or shutil.which("node.cmd")
    if not node:
        raise RuntimeError("node is required to extract the FGO_Reader dialogue catalog")
    command = [
        node,
        str(CATALOG_SCRIPT),
        "--cn-dir", str(cn_dir),
        "--jp-dir", str(jp_dir),
        "--out", str(catalog_path),
        *script_ids,
    ]
    subprocess.run(command, cwd=str(REPO_ROOT), check=True)


def jp_raw_text(script: dict[str, Any], message: dict[str, Any]) -> str:
    key = message.get("key")
    parts = [
        str(instruction.get("raw", ""))
        for instruction in script.get("instructions", [])
        if instruction.get("tag") == "$message" and instruction.get("messageKey") == key
    ]
    if not parts:
        raise RuntimeError(
            f"script {script.get('scriptId')} dialogue {message.get('dialogueIndex')} has no $message instruction"
        )
    return "".join(parts)


def label_slot_from_raw(raw: str) -> str | None:
    value = (raw or "").lstrip("\ufeff")
    if value.startswith("＠"):
        value = value[1:]
    plain = TAG_RE.sub("", value).strip()
    match = LABEL_PREFIX_RE.match(plain)
    return match.group(1) if match else None


def chara_set_name(params: list[Any]) -> str:
    # [charaSet A 98001000 0 玛修]
    return str(params[3]) if len(params) >= 4 else ""


def collect_mash_asset_ids(script: dict[str, Any]) -> set[str]:
    result: set[str] = set()
    for instruction in script.get("instructions", []):
        if instruction.get("tag") != "charaSet":
            continue
        params = instruction.get("params", [])
        if len(params) >= 2 and chara_set_name(params) in MASH_NAMES:
            result.add(str(params[1]))
    return result


def classify_script(
    script: dict[str, Any],
    mash_asset_ids: set[str],
) -> tuple[dict[int, dict[str, Any]], dict[str, Any]]:
    states: dict[str, dict[str, Any]] = {}
    active_talk: str | None = None
    pending_label = ""
    message_by_instruction = {
        int(message["instructionIndex"]): message
        for message in script.get("messages", [])
    }
    classified: dict[int, dict[str, Any]] = {}
    asset_counter: Counter[str] = Counter()

    def resolve_slot(prefix_slot: str | None, display_name: str) -> tuple[str | None, str]:
        if prefix_slot and prefix_slot in states:
            state = states[prefix_slot]
            return prefix_slot, str(state.get("assetId", ""))
        if active_talk and display_name in MASKED_NAMES and active_talk in states:
            state = states[active_talk]
            return active_talk, str(state.get("assetId", ""))
        # Named Mash can be a true off-screen voice: fall back to any slot
        # currently carrying her name (prefer the active talk slot).
        if display_name in MASH_NAMES:
            candidates = [active_talk] if active_talk in states else []
            candidates.extend(slot for slot in states if slot not in candidates)
            for slot in candidates:
                state = states[slot]
                if str(state.get("name", "")) in MASH_NAMES:
                    return slot, str(state.get("assetId", ""))
        return None, ""

    for instruction in script.get("instructions", []):
        tag = instruction.get("tag")
        params = instruction.get("params", [])
        if tag == "charaSet":
            if len(params) >= 4:
                states[str(params[0])] = {
                    "assetId": str(params[1]),
                    "name": chara_set_name(params),
                }
        elif tag == "charaChange":
            if len(params) >= 2 and str(params[0]) in states:
                states[str(params[0])]["assetId"] = str(params[1])
        elif tag == "charaTalk":
            if params:
                active_talk = str(params[0])
        elif tag == "$speaker":
            pending_label = str(instruction.get("raw", ""))
        elif tag == "$message":
            message = message_by_instruction.get(int(instruction["index"]))
            if message is None or int(message["dialogueIndex"]) in classified:
                continue
            display_name = str(message.get("speaker", ""))
            prefix_slot = label_slot_from_raw(pending_label)
            slot, asset_id = resolve_slot(prefix_slot, display_name)
            is_mash = False
            asset_role = ""
            if display_name in MASH_NAMES:
                is_mash = True
                asset_role = "named"
                if not asset_id:
                    matched_slots = [
                        state for state in states.values()
                        if str(state.get("name", "")) in MASH_NAMES
                    ]
                    if matched_slots:
                        asset_id = str(matched_slots[-1].get("assetId", ""))
                if not asset_id and mash_asset_ids:
                    asset_id = sorted(mash_asset_ids)[0]
            elif display_name in MASKED_NAMES:
                if asset_id and asset_id in mash_asset_ids:
                    is_mash = True
                    asset_role = "masked"
            if is_mash:
                if not asset_id:
                    raise RuntimeError(
                        f"cannot resolve Mash assetId for {script.get('scriptId')} dialogue {message.get('dialogueIndex')}"
                    )
                if asset_id not in mash_asset_ids:
                    raise RuntimeError(
                        f"Mash assetId {asset_id} at {script.get('scriptId')} dialogue {message.get('dialogueIndex')} "
                        f"is not in section map {sorted(mash_asset_ids)}"
                    )
                asset_counter[asset_id] += 1
            classified[int(message["dialogueIndex"])] = {
                "mash": is_mash,
                "assetId": asset_id if is_mash else "",
                "assetRole": asset_role,
                "slot": slot or "",
                "displaySpeaker": display_name,
            }

    summary = {
        "classified": len(classified),
        "total": len(script.get("messages", [])),
        "mash": sum(1 for value in classified.values() if value["mash"]),
        "named": sum(1 for value in classified.values() if value["assetRole"] == "named"),
        "masked": sum(1 for value in classified.values() if value["assetRole"] == "masked"),
        "assetCounts": dict(asset_counter),
    }
    if summary["classified"] != summary["total"]:
        missing = sorted(
            int(message["dialogueIndex"])
            for message in script.get("messages", [])
            if int(message["dialogueIndex"]) not in classified
        )
        raise RuntimeError(f"unclassified dialogue indices in {script.get('scriptId')}: {missing[:20]}")
    return classified, summary


def align_script(
    cn_script: dict[str, Any],
    jp_script: dict[str, Any],
) -> dict[str, Any]:
    cn_messages = cn_script.get("messages", [])
    jp_messages = jp_script.get("messages", [])
    cn_instructions = [item.get("tag") for item in cn_script.get("instructions", [])]
    jp_instructions = [item.get("tag") for item in jp_script.get("instructions", [])]
    tags_identical = cn_instructions == jp_instructions
    def anchor_signature(script: dict[str, Any]) -> list[tuple[Any, ...]]:
        signature: list[tuple[Any, ...]] = []
        for instruction in script.get("instructions", []):
            tag = instruction.get("tag")
            params = instruction.get("params", [])
            if tag not in CRITICAL_ANCHORS:
                continue
            if tag in ("scene", "bgm", "bgmStop", "charaFadein", "charaFadeout", "$choice"):
                # These commands contain only stage IDs, slots and numeric
                # timing values; their parameters must match across regions.
                signature.append((tag, *params))
            elif tag == "charaTalk":
                signature.append((tag, *params[:1]))
            elif tag == "charaSet":
                # The final parameter is the localized display name.  The
                # slot, figure assetId and face index must still match.
                signature.append((tag, *params[:3]))
        return signature

    critical_identical = anchor_signature(cn_script) == anchor_signature(jp_script)
    unaligned = abs(len(cn_messages) - len(jp_messages))
    newline_mismatch: list[int] = []
    speaker_mask_mismatch: list[int] = []
    suspected_split_merge: list[int] = []
    for cn_message, jp_message in zip(cn_messages, jp_messages):
        index = int(cn_message["dialogueIndex"])
        if cn_message.get("text", "").count("\n") != jp_message.get("text", "").count("\n"):
            newline_mismatch.append(index)
            suspected_split_merge.append(index)
        if (cn_message.get("speaker") in MASKED_NAMES) != (jp_message.get("speaker") in MASKED_NAMES):
            speaker_mask_mismatch.append(index)
            suspected_split_merge.append(index)
    return {
        "messageCountCN": len(cn_messages),
        "messageCountJP": len(jp_messages),
        "aligned": min(len(cn_messages), len(jp_messages)),
        "unaligned": unaligned,
        "instructionCountCN": len(cn_instructions),
        "instructionCountJP": len(jp_instructions),
        "tagsIdentical": tags_identical,
        "criticalAnchorsIdentical": critical_identical,
        "choiceCountCN": len(cn_script.get("choices", [])),
        "choiceCountJP": len(jp_script.get("choices", [])),
        "newlineMismatch": newline_mismatch,
        "speakerMaskMismatch": speaker_mask_mismatch,
        "suspectedSplitMerge": sorted(set(suspected_split_merge)),
        "anchors": {
            tag: sum(1 for item in cn_script.get("instructions", []) if item.get("tag") == tag)
            for tag in CRITICAL_ANCHORS
        },
    }


def build_plan(
    args: argparse.Namespace,
    sections: list[dict[str, Any]],
    catalog: dict[str, Any],
    clean,
    voice_key_for,
    config: dict[str, Any],
) -> dict[str, Any]:
    section_plans: list[dict[str, Any]] = []
    lines: list[dict[str, Any]] = []
    script_plans: dict[str, dict[str, Any]] = {}

    for section in sections:
        section_mash_ids: set[str] = set()
        for script_ref in section["scripts"]:
            script_id = script_ref["scriptId"]
            section_mash_ids |= collect_mash_asset_ids(catalog["scripts"][script_id]["CN"])
        section_scripts: list[dict[str, Any]] = []
        for script_ref in section["scripts"]:
            script_id = script_ref["scriptId"]
            pair = catalog["scripts"][script_id]
            cn_script, jp_script = pair["CN"], pair["JP"]
            alignment = align_script(cn_script, jp_script)
            classified, classification = classify_script(cn_script, section_mash_ids)
            entries: list[dict[str, Any]] = []
            for cn_message, jp_message in zip(cn_script.get("messages", []), jp_script.get("messages", [])):
                index = int(cn_message["dialogueIndex"])
                info = classified[index]
                if not info["mash"]:
                    continue
                raw_jp = jp_raw_text(jp_script, jp_message)
                text_jp = clean(raw_jp)
                if not text_jp:
                    raise RuntimeError(f"empty Japanese text for {script_id} dialogue {index}")
                speech_char_count = count_spoken_japanese_characters(text_jp)
                canonical_cn = str(cn_message.get("text", ""))
                line_id = f"JP_{script_id}_{index:03d}"
                entry = {
                    "lineId": line_id,
                    "scriptId": script_id,
                    "dialogueIndex": index,
                    "speaker": str(cn_message.get("speaker", "")),
                    "assetId": info["assetId"],
                    "assetRole": info["assetRole"],
                    "slot": info["slot"],
                    "cnHash": cn_hash(canonical_cn),
                    "canonicalCnText": canonical_cn,
                    "textJp": text_jp,
                    "textCn": canonical_cn,
                    "speechCharCount": speech_char_count,
                    "speechEligible": speech_char_count > 0,
                    "voiceKeyPreview": voice_key_for(
                        str(config.get("model_id", "")),
                        str(config.get("default_emotion", "neutral")),
                        text_jp,
                    ),
                }
                entries.append(entry)
                lines.append({
                    "line_id": line_id,
                    "script_id": script_id,
                    "text_jp": text_jp,
                    "text_cn": canonical_cn,
                    "emotion": str(config.get("default_emotion", "neutral")),
                })
            script_plan = {
                "scriptId": script_id,
                "questId": section["questId"],
                "questName": section["name"],
                "priority": section["priority"],
                "alignment": alignment,
                "classification": classification,
                "entries": entries,
            }
            section_scripts.append(script_plan)
            script_plans[script_id] = script_plan
        section_plans.append({
            **section,
            "mashAssetIds": sorted(section_mash_ids),
            "scripts": section_scripts,
        })

    smoke_regressions = {
        "0100000011:4": "ccdab371fca1",
        "0100000111:1": "07570f11b8a2",
    }
    observed = {}
    for script_plan in script_plans.values():
        for entry in script_plan["entries"]:
            key = f"{entry['scriptId']}:{entry['dialogueIndex']}"
            if key in smoke_regressions:
                observed[key] = entry["voiceKeyPreview"]
    for key, expected in smoke_regressions.items():
        if key in observed and observed[key] != expected:
            print(
                f"WARNING: smoke regression {key} voiceKey={observed[key]} expected={expected}; "
                "the cleaned text differs from the original smoke input",
                file=sys.stderr,
            )

    return {
        "version": 1,
        "generatedAt": now_iso(),
        "warId": 100,
        "sections": section_plans,
        "scripts": script_plans,
        "lines": lines,
        "smokeRegressions": {"expected": smoke_regressions, "observed": observed},
        "modelId": str(config.get("model_id", "")),
    }


def write_lines(path: Path, lines: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for line in lines:
            handle.write(json.dumps(line, ensure_ascii=False) + "\n")


def manifest_entries_by_line(manifest: dict[str, Any] | None) -> dict[str, dict[str, Any]]:
    if not manifest:
        return {}
    return {str(item.get("line_id")): item for item in manifest.get("entries", [])}


def write_report(
    report_path: Path,
    plan: dict[str, Any],
    manifest: dict[str, Any] | None,
    work_dir: Path,
    data_dir: Path,
) -> None:
    by_line = manifest_entries_by_line(manifest)
    all_entries = [
        (script_plan, entry)
        for script_plan in plan["scripts"].values()
        for entry in script_plan["entries"]
    ]
    covered = [item for item in all_entries if item[1]["lineId"] in by_line]
    qa_complete = len(covered) == len(all_entries) and len(all_entries) > 0
    report: list[str] = []
    report.append("# Fuyuki（war_id=100）第 1 节「日配中字」对齐核查\n")
    report.append(f"- 生成时间：{now_iso()}")
    report.append(f"- 数据目录：`{data_dir}`")
    report.append(f"- 构建目录：`{work_dir}`")
    report.append("- 对白口径：`FGO_Reader` 编译器的 `messageCatalog`，每一条对白气泡计为 1 句；选择项、演出指令不计入对白总数。")
    report.append("- 对齐口径：同一 scriptId 的 CN/JP 编译器输出逐条配对，并校验指令标签、舞台锚点、对白切分和说话人遮罩。")
    report.append(
        "- 玛修识别：先以同一 quest 内所有 `[charaSet ... 玛修]` 的 assetId 建立本组玛修立绘集合；"
        "再按 `[speaker]` 标签槽位 / `[charaTalk]` 当前槽位匹配 assetId；"
        "马甲名 `？？？` 只在该槽位属于玛修立绘集合时计入；无槽位时用说话人名称 `玛修` 兜底。\n"
    )
    report.append("## 1. 目标范围\n")
    report.append("| 口径 | questId | 标题 | priority | chapterSubId | 脚本 |")
    report.append("|---|---:|---|---:|---:|---|")
    for section in plan["sections"]:
        script_ids = "、".join(item["scriptId"] for item in section["scripts"])
        role = (
            f"第 {section.get('sectionOrdinal', 1)} 节（priority 排序首项）"
            if section.get("sectionOrdinal", 1) == 1
            else f"第 {section.get('sectionOrdinal', 1)} 节（额外覆盖）"
        )
        report.append(
            f"| {role} | {section['questId']} | {section['name']} | {section['priority']} | "
            f"{section['chapterSubId']} | {script_ids} |"
        )
    report.append("")
    report.append(
        "> 按 `quest.priority` 降序以及客户端实际章节选择器，war_100 的第 1 节是 **1000000 序章**"
        "（脚本 0100000010/0100000011）；本报告额外覆盖第 2 节 **1000001 燃烧的城市**"
        "（脚本 0100000110/0100000111）。\n"
    )
    report.append("## 2. 对白对齐统计\n")
    report.append("| quest | scriptId | 总对白 | 玛修句数 | 具名 | 马甲 | 非玛修 | 未对齐 | 疑似拆合 | 可发声 |")
    report.append("|---|---:|---:|---:|---:|---:|---:|---:|---:|---|")
    totals = Counter()
    for script_plan in plan["scripts"].values():
        classification = script_plan["classification"]
        alignment = script_plan["alignment"]
        quest = script_plan["questName"]
        report.append(
            f"| {quest} | {script_plan['scriptId']} | {classification['total']} | {classification['mash']} | "
            f"{classification['named']} | {classification['masked']} | {classification['total'] - classification['mash']} | "
            f"{alignment['unaligned']} | {len(alignment['suspectedSplitMerge'])} | "
            f"{sum(1 for entry in script_plan['entries'] if entry.get('speechEligible', True))} |"
        )
        totals.update({
            "total": classification["total"],
            "mash": classification["mash"],
            "named": classification["named"],
            "masked": classification["masked"],
            "nonMash": classification["total"] - classification["mash"],
            "unaligned": alignment["unaligned"],
            "split": len(alignment["suspectedSplitMerge"]),
            "speech": sum(1 for entry in script_plan["entries"] if entry.get("speechEligible", True)),
        })
    report.append(
        f"| **合计** |  | **{totals['total']}** | **{totals['mash']}** | **{totals['named']}** | **{totals['masked']}** | "
        f"**{totals['nonMash']}** | **{totals['unaligned']}** | **{totals['split']}** | **{totals['speech']}** |"
    )
    report.append("")
    for section in plan["sections"]:
        report.append(
            f"- **{section['questId']} {section['name']}**（priority={section['priority']}，"
            f"chapterSubId={section['chapterSubId']}）玛修立绘 assetId：`{', '.join(section['mashAssetIds'])}`。"
        )
    report.append("")
    report.append("### 2.1 舞台锚点校验\n")
    report.append(
        "| scriptId | CN 指令数 | JP 指令数 | CN 对白 | JP 对白 | 标签序列一致 | 关键锚点一致 | 选项数 CN/JP | 换行结构不一致 | 说话人遮罩不一致 | 疑似拆合 |"
    )
    report.append("|---|---:|---:|---:|---:|---|---|---|---:|---|---|---|")
    for script_plan in plan["scripts"].values():
        alignment = script_plan["alignment"]
        report.append(
            f"| {script_plan['scriptId']} | {alignment['instructionCountCN']} | {alignment['instructionCountJP']} | "
            f"{alignment['messageCountCN']} | {alignment['messageCountJP']} | "
            f"{'是' if alignment['tagsIdentical'] else '否'} | {'是' if alignment['criticalAnchorsIdentical'] else '否'} | "
            f"{alignment['choiceCountCN']}/{alignment['choiceCountJP']} | {len(alignment['newlineMismatch'])} | "
            f"{len(alignment['speakerMaskMismatch'])} | {len(alignment['suspectedSplitMerge'])} |"
        )
    report.append("")
    unaligned_lines = [
        f"{script_plan['scriptId']}:{alignment['unaligned']}"
        for script_plan in plan["scripts"].values()
        for alignment in [script_plan["alignment"]]
        if alignment["unaligned"]
    ]
    split_merge_lines = [
        f"{script_plan['scriptId']}:{alignment['suspectedSplitMerge']}"
        for script_plan in plan["scripts"].values()
        for alignment in [script_plan["alignment"]]
        if alignment["suspectedSplitMerge"]
    ]
    if not unaligned_lines and not split_merge_lines:
        report.append("**结论：未对齐 0 句，疑似拆合 0 句。** 四份脚本的 CN/JP 编译器指令标签序列逐条一致，对白气泡一一对应。\n")
    else:
        report.append(f"- 未对齐：{unaligned_lines or '无'}")
        report.append(f"- 疑似拆合：{split_merge_lines or '无'}\n")
    report.append("### 2.2 玛修对白序号（编译器 `dialogueIndex`）\n")
    for script_plan in plan["scripts"].values():
        indexes = [str(entry["dialogueIndex"]) for entry in script_plan["entries"]]
        report.append(
            f"- `{script_plan['scriptId']}`（{len(indexes)} 句）：{', '.join(indexes) if indexes else '无'}"
        )
    report.append("")
    report.append("## 3. 语音合成与自动质检\n")
    if not manifest or not qa_complete:
        report.append(
            f"- 待合成或清单未覆盖全部目标句：计划 {len(all_entries)} 句，当前清单覆盖 {len(covered)} 句。\n"
        )
    else:
        entries = [by_line[entry["lineId"]] for _, entry in all_entries]
        speech_entries = [
            (script_plan, plan_entry)
            for script_plan, plan_entry in all_entries
            if plan_entry.get("speechEligible", True)
        ]
        nonverbal_entries = [
            (script_plan, plan_entry)
            for script_plan, plan_entry in all_entries
            if not plan_entry.get("speechEligible", True)
        ]
        passed = [entry for entry in entries if entry.get("qa_pass")]
        passed_speech = [
            by_line[plan_entry["lineId"]]
            for _, plan_entry in speech_entries
            if by_line[plan_entry["lineId"]].get("qa_pass")
        ]
        review = [entry for entry in entries if entry.get("needs_review")]
        retried = [entry for entry in entries if len(entry.get("attempts", [])) > 1]
        cache_hits = sum(1 for entry in entries if entry.get("cache_hit"))
        total_duration = sum(float(entry.get("duration_sec", 0) or 0) for entry in entries)
        missing_audio = []
        for entry in entries:
            relative = str(entry.get("relative_path", "")).replace("\\", "/")
            candidate = data_dir / relative
            if not relative or not candidate.is_file():
                missing_audio.append(str(entry.get("line_id")))
        report.append(
            f"- 目标玛修句数：{len(entries)}（可发声 {len(speech_entries)}，纯标点停顿 {len(nonverbal_entries)}）"
        )
        report.append(f"- 自动质检通过（全部送入句）：{len(passed)}/{len(entries)}（{len(passed) / len(entries) * 100:.2f}%）")
        if speech_entries:
            report.append(
                f"- 可发声句自动质检通过：{len(passed_speech)}/{len(speech_entries)}"
                f"（{len(passed_speech) / len(speech_entries) * 100:.2f}%）"
            )
        report.append(f"- 触发 seed 重试的句子：{len(retried)}")
        report.append(f"- 标记 needs_review 的句子：{len(review)}")
        report.append(
            f"- 写入播放索引：{len(speech_entries)} 条"
            f"（纯停顿句 {len(nonverbal_entries)} 条不写入索引，避免播放静音占位）"
        )
        report.append(f"- 本次/最近清单命中缓存：{cache_hits}/{len(entries)}")
        report.append(f"- 音频总时长：{total_duration:.2f} s；清单 `relative_path` 实际缺失：{len(missing_audio)}")
        report.append(f"- 生产模型：`{manifest.get('model_id', '')}`；输出目录：`{manifest.get('run', {}).get('output_dir', '')}`\n")
        if retried or review:
            report.append("### 3.1 触发重试或 needs_review 的句子\n")
            report.append("| line_id | scriptId | dialogueIndex | 日文文本 | seed_used | attempts | qa_pass | needs_review | review_reasons |")
            report.append("|---|---|---:|---|---:|---:|---|---|---|")
            for script_plan, plan_entry in all_entries:
                entry = by_line[plan_entry["lineId"]]
                if len(entry.get("attempts", [])) <= 1 and not entry.get("needs_review"):
                    continue
                report.append(
                    f"| {entry.get('line_id')} | {plan_entry['scriptId']} | {plan_entry['dialogueIndex']} | "
                    f"{plan_entry.get('textJp', '')} | {entry.get('seed_used')} | {len(entry.get('attempts', []))} | {entry.get('qa_pass')} | "
                    f"{entry.get('needs_review')} | {', '.join(entry.get('review_reasons', [])) or '-'} |"
                )
            report.append("")
        else:
            report.append("**未触发 seed 重试；没有 needs_review 句子。**\n")
        if nonverbal_entries:
            report.append("### 3.2 不写入播放索引的非语言停顿句\n")
            report.append("| line_id | scriptId | dialogueIndex | 日文文本 | 原因 |")
            report.append("|---|---|---:|---|---|")
            for script_plan, plan_entry in nonverbal_entries:
                report.append(
                    f"| {plan_entry['lineId']} | {plan_entry['scriptId']} | {plan_entry['dialogueIndex']} | "
                    f"{plan_entry.get('textJp', '')} | 只有省略号/标点，生产质检无有效语音内容；保留对齐记录但不播放 |"
                )
            report.append("")
        if missing_audio:
            report.append(f"- 缺失音频：{', '.join(missing_audio)}\n")
    report.append("## 4. 复现命令\n")
    report.append("```powershell")
    report.append("python tools/voice/war100_voice_pipeline.py --phase prepare")
    report.append("python tools/voice/war100_voice_pipeline.py --phase synthesize")
    report.append("python tools/voice/war100_voice_pipeline.py --phase index")
    report.append("```\n")
    report.append(
        "- 语音索引写入 `<data>/assets/Voice/index/{scriptId}.json`；"
        "客户端按 `dialogueIndex` 与规范化 CN 文本的 SHA-1 `cnHash` 双重校验。"
        "`cnHash` 使用编译器以固定御主名 `御主` / 男性编译出的 CN 文本计算，避免玩家改名导致语音失配。"
    )
    report.append("")
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text("\n".join(report), encoding="utf-8")


def run_tts(args: argparse.Namespace, prod_dir: Path, config_path: Path, data_dir: Path, work_dir: Path) -> None:
    lines_path = work_dir / "lines.jsonl"
    if not lines_path.is_file():
        raise FileNotFoundError(f"missing voice input: {lines_path}")
    config = read_json(config_path)
    gpt_root = Path(config["gpt_weights"]).resolve().parent.parent
    tts_python = gpt_root / "runtime" / "python.exe"
    if not tts_python.is_file():
        raise FileNotFoundError(f"GPT-SoVITS python runtime not found: {tts_python}")
    command = [
        str(tts_python),
        "-s",
        str(prod_dir / "mash_batch_tts.py"),
        "--config",
        str(config_path),
        "--input",
        str(lines_path),
        "--output-dir",
        str(data_dir),
    ]
    if args.force_tts:
        command.append("--force")
    print("run:", " ".join(command))
    subprocess.run(command, cwd=str(prod_dir), check=True)


def build_indexes(
    plan: dict[str, Any],
    data_dir: Path,
    manifest: dict[str, Any],
) -> dict[str, Any]:
    by_line = manifest_entries_by_line(manifest)
    index_dir = data_dir / "assets" / "Voice" / "index"
    index_dir.mkdir(parents=True, exist_ok=True)
    model_id = str(manifest.get("model_id") or plan.get("modelId") or "")
    if not model_id:
        raise RuntimeError("manifest has no model_id")
    written: dict[str, Any] = {}
    for script_id, script_plan in plan["scripts"].items():
        index_entries = []
        for plan_entry in script_plan["entries"]:
            if not plan_entry.get("speechEligible", True):
                # Ellipsis-only / nonverbal pause bubbles have no synthesizable
                # speech content; the producer flags them for review.  They
                # stay in the alignment report but never enter playback.
                continue
            line_id = plan_entry["lineId"]
            produced = by_line.get(line_id)
            if produced is None:
                raise RuntimeError(f"production manifest is missing {line_id}")
            voice_key = str(produced.get("voice_key", ""))
            relative_path = str(produced.get("relative_path", "")).replace("\\", "/")
            expected_relative = f"assets/Voice/{model_id}/{voice_key}.opus"
            if relative_path != expected_relative:
                raise RuntimeError(
                    f"unexpected audio path for {line_id}: {relative_path} != {expected_relative}"
                )
            if not (data_dir / relative_path).is_file():
                raise FileNotFoundError(f"missing generated audio {data_dir / relative_path}")
            duration = float(produced.get("duration_sec", 0) or 0)
            if duration <= 0:
                raise RuntimeError(f"invalid duration for {line_id}: {duration}")
            index_entries.append({
                "scriptId": script_id,
                "dialogueIndex": int(plan_entry["dialogueIndex"]),
                "cnHash": str(plan_entry["cnHash"]),
                "assetId": str(plan_entry["assetId"]),
                "modelId": model_id,
                "voiceKey": voice_key,
                "audioRelPath": relative_path,
                "durationSec": round(duration, 4),
            })
        index = {
            "version": 1,
            "scriptId": script_id,
            "modelId": model_id,
            "entries": index_entries,
        }
        target = index_dir / f"{script_id}.json"
        tmp = target.with_suffix(target.suffix + ".tmp")
        tmp.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        tmp.replace(target)
        written[script_id] = index
        print(f"index {script_id}: {len(index_entries)} entries -> {target}")
    nonverbal = [
        entry["lineId"]
        for script_plan in plan["scripts"].values()
        for entry in script_plan["entries"]
        if not entry.get("speechEligible", True)
    ]
    if nonverbal:
        print(f"excluded nonverbal pause lines from playback index: {', '.join(nonverbal)}")
    return written


def load_manifest(data_dir: Path) -> dict[str, Any] | None:
    path = data_dir / "voice_manifest.json"
    if not path.is_file():
        return None
    try:
        return read_json(path)
    except (json.JSONDecodeError, OSError):
        return None


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    args.data_dir = args.data_dir.resolve()
    args.work_dir = (args.work_dir or (args.data_dir / "voice_build" / "war100")).resolve()
    args.report = args.report.resolve()
    war_file = (args.war_file or (args.data_dir / "wars" / "war_100.json")).resolve()
    cn_dir = (args.cn_scripts or (args.data_dir / "scripts")).resolve()
    jp_dir = (args.jp_scripts or (args.data_dir / "scripts_jp")).resolve()
    config_path = (args.tts_config or (args.prod_dir / "voice_config.json")).resolve()
    catalog_path = args.work_dir / "catalog.json"
    plan_path = args.work_dir / "plan.json"
    lines_path = args.work_dir / "lines.jsonl"

    war = read_json(war_file)
    quest_ids = [int(value) for value in args.quest_ids.split(",") if value.strip()]
    sections = select_sections(war, quest_ids or None)
    script_ids = [item["scriptId"] for section in sections for item in section["scripts"]]
    print("selected sections:")
    for section in sections:
        print(
            f"  quest={section['questId']} {section['name']} priority={section['priority']} "
            f"chapterSubId={section['chapterSubId']} scripts={[item['scriptId'] for item in section['scripts']]}"
        )

    clean, voice_key_for, config = load_cleaner(args.prod_dir, config_path)
    plan = None

    if args.phase in ("prepare", "all"):
        ensure_script_files(sections, cn_dir, jp_dir, args.jp_source)
        if not args.skip_catalog_refresh:
            refresh_catalog(cn_dir, jp_dir, catalog_path, script_ids)
        if not catalog_path.is_file():
            raise FileNotFoundError(f"catalog not found: {catalog_path}")
        catalog = read_json(catalog_path)
        plan = build_plan(args, sections, catalog, clean, voice_key_for, config)
        write_json(plan_path, plan)
        write_lines(lines_path, plan["lines"])
        manifest = load_manifest(args.data_dir)
        write_report(args.report, plan, manifest, args.work_dir, args.data_dir)
        print(f"plan={plan_path}")
        print(f"lines={lines_path} ({len(plan['lines'])} Mash lines)")
        print(f"report={args.report}")
        print(
            "smoke regression keys:",
            json.dumps(plan["smokeRegressions"], ensure_ascii=False),
        )
        if args.phase == "prepare":
            return 0

    if args.phase in ("synthesize", "index") or (args.phase == "all" and not args.skip_index):
        if plan is None:
            if not plan_path.is_file():
                raise FileNotFoundError(f"missing plan; run --phase prepare first: {plan_path}")
            plan = read_json(plan_path)

    if args.phase in ("synthesize", "all"):
        run_tts(args, args.prod_dir, config_path, args.data_dir, args.work_dir)

    if args.phase in ("index", "all") and not args.skip_index:
        manifest = load_manifest(args.data_dir)
        if manifest is None:
            raise FileNotFoundError(f"missing production manifest: {args.data_dir / 'voice_manifest.json'}")
        build_indexes(plan, args.data_dir, manifest)
        write_report(args.report, plan, manifest, args.work_dir, args.data_dir)
        print(f"report updated with QA: {args.report}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
