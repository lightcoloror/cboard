"""Generate the offline Mandarin pack from bundled, public app vocabulary.

Windows OneCore Huihui and FFmpeg must be available locally.
"""
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
VOICE = "MSTTS_V110_zhCN_HuihuiM"
MAX_BYTES = 3_500_000
BOARDS = {
    "root": None,
    "pi-core-words-v1": None,
    "pi-repair-v1": None,
    "BJgYav2vp-": None,  # Quick chat
    "SkmWY6DhwpW": None,  # Medical
    "rJ3FTw2D6b": None,  # Body
    "Bk6tTD2vaZ": None,  # Face
    "HkYF6DnP6-": None,  # Emotions
    "H1iZY6DnvT-": None,  # Hygiene
    "ryLbKpv3PpZ": None,  # Family
    "HJmKTw2vT-": 12,  # Drinks
    "r1-FTvnvaW": 12,  # Food
    "SywlK6Phv6Z": 18,  # Common actions
    "SkNbtaP3vaZ": 12,  # Position
    "tuyujia-reviewed-common-v1": 42,
    "tyj-clinic-pack-v1": None,
}
EXTRA_CORE_TILE_IDS = {
    "tuyujia-builtin-cold-water",
    "tuyujia-builtin-ice-water",
    "tuyujia-builtin-hot-water",
}


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def normalize(text):
    return re.sub(r"[\s。！？!?,，、；;：:]+$", "", unicodedata.normalize("NFKC", text).strip())


def extract():
    boards = {board["id"]: board for board in load_json(ROOT / "src/api/boards.json")["advanced"]}
    messages = load_json(ROOT / "src/translations/zh-CN.json")
    messages.update(load_json(ROOT / "src/translations/zh-CN.aac-review.json"))
    core = set()
    for board_id, limit in BOARDS.items():
        tiles = boards[board_id]["tiles"]
        labels = (
            (tile.get("vocalization") if not tile.get("standaloneVocalization") else None)
            or tile.get("label") or messages.get(tile.get("labelKey"), "")
            for tile in tiles
        )
        chinese = [normalize(label) for label in labels if re.search(r"[\u3400-\u9fff]", label)]
        core.update(chinese[:limit])
        for tile in tiles:
            if tile.get("id") in EXTRA_CORE_TILE_IDS:
                label = tile.get("label") or messages.get(tile.get("labelKey"), "")
                if label:
                    core.add(normalize(label))
            if tile.get("standaloneVocalization"):
                label = tile.get("label") or messages[tile["labelKey"]]
                core.update(map(normalize, (label, tile["vocalization"])))
    if not 150 <= len(core) <= 320:
        raise ValueError(f"Core vocabulary outside 150–320 entries: {len(core)}")

    support = ROOT / "src/common/communicationSupport"
    emergency_source = (support / "emergencyCommunication.js").read_text(encoding="utf-8")
    fixed_block = emergency_source.split("export const FIXED_EMERGENCY_COMMUNICATION_PHRASES", 1)[1].split("]);", 1)[0]
    emergency = [normalize(text) for text in re.findall(r"^\s+text: '([^']+)',", fixed_block, re.M)]
    presets_block = emergency_source.split("export const EMERGENCY_CUSTOM_SLOT_PRESETS", 1)[1].split("});", 1)[0]
    emergency_presets = [normalize(text) for text in re.findall(r"^\s+text: '([^']+)',", presets_block, re.M)]
    starters_source = (support / "savedPhrasePreparation.js").read_text(encoding="utf-8")
    starters_list = starters_source.split("export const SAVED_PHRASE_STARTERS = [", 1)[1].split("].map", 1)[0]
    starters = re.findall(r"\['[^']+', '[^']+', '([^']+)'\]", starters_list)
    if len(set(emergency)) != 8 or not starters:
        raise ValueError("Could not extract all S02 phrases or the built-in phrase starters")
    floor_holder = load_json(support / "floorHolder.json")["text"]
    honest_audio_source = (support / "audioHonestStatus.js").read_text(encoding="utf-8")
    test_audio_match = re.search(r"TEST_AUDIO_PHRASE\s*=\s*'([^']+)'", honest_audio_source)
    if not test_audio_match:
        raise ValueError("Could not extract TEST_AUDIO_PHRASE from audioHonestStatus.js")
    test_audio = test_audio_match.group(1)
    extra_retained = ["请安静"]
    return sorted(core), emergency, emergency_presets + extra_retained, starters, floor_holder, test_audio


def main():
    core, emergency, emergency_extras, starters, floor_holder, test_audio = extract()
    guide = load_json(ROOT / "src/components/Board/BoardTour/prompts.json")
    prompts = [normalize(text) for text in guide.values()]
    entries = {
        text: hashlib.sha256(text.encode("utf-8")).hexdigest()[:16] + ".mp3"
        for text in sorted(
            set(core + emergency + emergency_extras + starters + prompts + [normalize(floor_holder), normalize(test_audio)])
        )
    }
    if len(entries) != len(set(entries.values())):
        raise ValueError("Asset filename collision")

    pack = ROOT / "public/audio/zh-CN"
    format_info = {
        "version": 1, "lang": "zh-CN", "voice": VOICE, "rate": -1,
        "sampleRate": 24000, "channels": 1, "bitRate": 32000,
    }
    with TemporaryDirectory(prefix="cboard-mandarin-") as temp:
        stage = Path(temp)
        jobs = stage / "jobs.json"
        previous_manifest = pack / "manifest.json"
        previous = load_json(previous_manifest) if previous_manifest.exists() else {}
        same_format = all(previous.get(key) == value for key, value in format_info.items())
        previous_entries = previous.get("entries", {}) if same_format else {}
        pending = {}
        for text, filename in entries.items():
            existing = pack / filename
            if previous_entries.get(text) == filename and existing.is_file() and existing.stat().st_size >= 700:
                shutil.copyfile(existing, stage / filename)
            else:
                pending[text] = filename
        if pending:
            write_json(jobs, pending)
            subprocess.run([
                "powershell.exe", "-NoProfile", "-File", str(ROOT / "scripts/synthesize-offline-mandarin.ps1"),
                "-Jobs", str(jobs), "-VoiceName", VOICE,
            ], check=True)
        for filename in pending.values():
            mp3 = stage / filename
            subprocess.run([
                "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-i", str(mp3.with_suffix(".wav")),
                "-af", "silenceremove=start_periods=1:start_threshold=-52dB:start_silence=0.02,"
                "areverse,silenceremove=start_periods=1:start_threshold=-52dB:start_silence=0.03,areverse",
                "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "32k", str(mp3),
            ], check=True)
            if mp3.stat().st_size < 700:
                raise ValueError(f"Unexpectedly short clip: {filename}")

        manifest = {
            **format_info,
            "coreCount": len(core), "emergency": emergency, "starters": starters,
            "floorHolder": normalize(floor_holder), "entries": entries,
        }
        write_json(stage / "manifest.json", manifest)
        file_names = {*entries.values(), "manifest.json"}
        total = sum((stage / name).stat().st_size for name in file_names)
        if total > MAX_BYTES:
            raise ValueError(f"Pack exceeds {MAX_BYTES} bytes: {total}")

        pack.mkdir(parents=True, exist_ok=True)
        stale = {file.name for file in pack.iterdir()} - file_names
        if stale:
            raise ValueError(f"Retire old audio assets explicitly before regenerating: {sorted(stale)}")
        for name in sorted(file_names):
            shutil.copyfile(stage / name, pack / name)
        # The bundled lookup makes clip selection synchronous on the first gesture.
        write_json(ROOT / "src/providers/SpeechProvider/staticMandarinEntries.json", entries)
        print(f"{len(entries)} clips ({len(core)} board entries, {len(emergency)} S02, "
              f"{len(starters)} starters, {len(prompts)} prompts, floor holder, test), {total} bytes including the manifest; "
              f"{len(pending)} synthesized")


if __name__ == "__main__":
    main()
