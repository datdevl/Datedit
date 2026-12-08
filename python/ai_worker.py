from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path


FILLER_WORDS = {
    "à", "ờ", "ừ", "ừm", "ừhm", "ờm", "ừm,", "à,", "thì", "kiểu", "kiểu như",
    "nói chung", "actually", "um", "uh", "erm", "like", "you know",
}


def normalize_word(value: str) -> str:
    return re.sub(r"^[^\\wÀ-ỹ]+|[^\\wÀ-ỹ]+$", "", value.lower(), flags=re.UNICODE)


def detect_silences(video_path: str) -> tuple[list[dict], list[str]]:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return [], ["Không tìm thấy FFmpeg nên bỏ qua phát hiện khoảng lặng."]
    command = [
        ffmpeg, "-hide_banner", "-i", video_path,
        "-af", "silencedetect=noise=-42dB:d=0.5",
        "-f", "null", "-"
    ]
    try:
        result = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", errors="replace")
    except OSError as exc:
        return [], [f"Không chạy được FFmpeg silencedetect: {exc}"]
    log = result.stderr or ""
    starts = [float(x) for x in re.findall(r"silence_start: ([0-9.]+)", log)]
    ends = [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", log)]
    cuts = []
    for index, start in enumerate(starts):
        end = ends[index] if index < len(ends) else None
        if end is None or end - start < 0.55:
            continue
        cut_start = start + 0.08
        cut_end = end - 0.08
        if cut_end - cut_start >= 0.35:
            cuts.append({
                "id": f"silence-{index + 1}",
                "reason": "silence",
                "label": "Khoảng lặng",
                "detail": "Phát hiện bằng FFmpeg silencedetect (-42 dB).",
                "startSec": round(cut_start, 3),
                "endSec": round(cut_end, 3),
                "selectedForRemoval": False,
                "isDemo": False,
            })
    return cuts, []


def transcribe(video_path: str, model_name: str, language: str, compute_device: str) -> tuple[list[dict], list[dict], list[str]]:
    try:
        import whisperx
    except Exception as exc:
        raise RuntimeError(
            "Chưa cài WhisperX. Chạy scripts\\install-ai.ps1 trong thư mục dự án. "
            f"Chi tiết: {exc}"
        ) from exc

    warnings: list[str] = []
    audio = whisperx.load_audio(video_path)
    requested_device = "cuda" if compute_device in ("auto", "cuda-gpu") else "cpu"
    device = requested_device
    compute_type = "float16" if device == "cuda" else "int8"

    try:
        model = whisperx.load_model(model_name, device, compute_type=compute_type, language=language)
        result = model.transcribe(audio, batch_size=4 if device == "cuda" else 1, language=language)
    except Exception as exc:
        if device != "cuda" or compute_device == "cuda-gpu":
            raise RuntimeError(f"WhisperX không thể chạy trên {device}: {exc}") from exc
        warnings.append(f"GPU CUDA không khả dụng; đã chuyển sang CPU int8. Chi tiết: {exc}")
        device = "cpu"
        model = whisperx.load_model(model_name, device, compute_type="int8", language=language)
        result = model.transcribe(audio, batch_size=1, language=language)

    try:
        detected_language = result.get("language") or language
        align_model, metadata = whisperx.load_align_model(
            language_code=detected_language, device=device
        )
        result = whisperx.align(
            result["segments"], align_model, metadata, audio, device,
            return_char_alignments=False
        )
    except Exception as exc:
        warnings.append(f"Không căn chỉnh được timestamp từng từ; dùng timestamp phân đoạn. Chi tiết: {exc}")

    transcript = []
    filler_cuts = []
    word_counter = 0
    for line_index, segment in enumerate(result.get("segments", [])):
        start = float(segment.get("start", 0.0))
        end = float(segment.get("end", start))
        text = str(segment.get("text", "")).strip()
        words = []
        for item in segment.get("words", []) or []:
            word = str(item.get("word", "")).strip()
            if not word:
                continue
            word_start = float(item.get("start", start))
            word_end = float(item.get("end", max(word_start + 0.05, end)))
            is_filler = normalize_word(word) in FILLER_WORDS
            word_counter += 1
            words.append({
                "id": f"word-{word_counter}",
                "word": word,
                "startSec": round(word_start, 3),
                "endSec": round(max(word_start, word_end), 3),
                "isFiller": is_filler,
            })
            if is_filler and word_end > word_start:
                filler_cuts.append({
                    "id": f"filler-{word_counter}",
                    "reason": "filler",
                    "label": f"Từ đệm: {word}",
                    "detail": "Nhận diện từ đệm từ transcript WhisperX; hãy nghe lại trước khi xóa.",
                    "startSec": round(max(0.0, word_start - 0.04), 3),
                    "endSec": round(word_end + 0.04, 3),
                    "selectedForRemoval": False,
                    "isDemo": False,
                })
        if not words and text:
            words = [{
                "id": f"word-line-{line_index + 1}",
                "word": text,
                "startSec": round(start, 3),
                "endSec": round(end, 3),
                "isFiller": False,
            }]
        if end > start and text:
            transcript.append({
                "id": f"transcript-{line_index + 1}",
                "speaker": "Người nói 1",
                "startSec": round(start, 3),
                "endSec": round(end, 3),
                "text": text,
                "words": words,
            })
    return transcript, filler_cuts, warnings


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--model", choices=["small", "medium", "large-v3"], default="small")
    parser.add_argument("--language", choices=["vi", "en"], default="vi")
    parser.add_argument("--device", choices=["auto", "cuda-gpu", "cpu"], default="auto")
    args = parser.parse_args()

    video = Path(args.input)
    if not video.is_file():
        raise RuntimeError(f"Không tìm thấy video nguồn: {video}")

    transcript, filler_cuts, warnings = transcribe(
        str(video), args.model, args.language, args.device
    )
    silence_cuts, silence_warnings = detect_silences(str(video))
    cuts = sorted(silence_cuts + filler_cuts, key=lambda item: item["startSec"])
    payload = {
        "transcript": transcript,
        "suggestedCuts": cuts,
        "warnings": warnings + silence_warnings,
    }
    print(json.dumps(payload, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        raise SystemExit(1)
