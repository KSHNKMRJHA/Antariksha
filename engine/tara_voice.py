"""Hears what the person says. The sound goes from the Studio's page to Qwen3-ASR 0.6B, which runs on this PC in the same
way as the language model. No sound is written to the disk, and none leaves the PC.
"""
from __future__ import annotations

import base64
import binascii
import re
import struct

import tara_files
from tara_run import Runner

RATE = 16000
LONGEST = 30                                    # seconds of speech
SHORTEST = 0.3

model = Runner(lambda: ["--model", str(tara_files.path("qwen3-asr-0.6b-q8.gguf")), "--mmproj", str(tara_files.path("qwen3-asr-0.6b-ear-q8.gguf")),
                        "--ctx-size", "2048", "--parallel", "1"], quiet=300)
stop = model.stop


def _sound(coded) -> bytes:
    """The WAV file of the page, checked and written anew, so that only plain sound reaches the model."""
    try:
        raw = base64.b64decode(coded, validate=True) if isinstance(coded, str) else b""
    except (binascii.Error, ValueError):
        raw = b""
    if raw[:4] != b"RIFF" or raw[8:16] != b"WAVEfmt " or raw[36:40] != b"data" or struct.unpack("<HHI", raw[20:28]) != (1, 1, RATE) or raw[34:36] != b"\x10\x00":
        raise ValueError("This is no sound that Tara can read.")
    pcm = raw[44:]
    pcm = pcm[:len(pcm) // 2 * 2]
    if not SHORTEST <= len(pcm) / 2 / RATE <= LONGEST + 1:
        raise ValueError("Speak for up to half a minute.")
    return struct.pack("<4sI8sIHHIIHH4sI", b"RIFF", 36 + len(pcm), b"WAVEfmt ", 16, 1, 1, RATE, 2 * RATE, 2, 16, b"data", len(pcm)) + pcm


def told(text: str) -> tuple[str, str]:
    """The words, and the language that the model names before them."""
    head, mark, words = text.partition("<asr_text>")
    named = re.search(r"language\s+(\w+)", head)
    words = " ".join((words if mark else re.sub(r"^\s*language\s+\w+\s*", "", text)).split())
    return re.sub(r"<[^<>]*>", "", words).strip()[:300], named[1] if named else ""


# what a speech model writes for silence, a click or a breath: a small word with nothing behind it
NOISE = re.compile(r"^(?:the|a|an|and|so|but|uh|i|it|of|to|you|thankyouforwatching|h+m+|u+h+m*|u+m+|m+|a+h+|o+h+|e+r+|हम्म|[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]{1,2})$", re.I)


SPOKEN = {"es": "Spanish", "fr": "French", "de": "German", "pt": "Portuguese", "ru": "Russian", "ar": "Arabic", "zh": "Chinese", "ja": "Japanese", "ko": "Korean", "id": "Indonesian",
          "tr": "Turkish", "vi": "Vietnamese"}


def hear(body: dict) -> dict:
    if not tara_files.ready("hear"):
        return {"error": "Tara's ears are not downloaded yet."}
    try:
        sound = _sound(body.get("wav"))
    except ValueError as exc:
        return {"error": str(exc)}
    if not model.busy.acquire(timeout=100):
        return {"error": "Tara is still listening to what you said before."}
    try:
        model.wake()
        asked = [{"role": "user", "content": [{"type": "input_audio", "input_audio": {"data": base64.b64encode(sound).decode(), "format": "wav"}}]}]
        words, language = told(model.say({"temperature": 0, "max_tokens": 200, "messages": asked}))
        if words and language not in ("English", "Hindi", SPOKEN.get(str(body.get("lang")))) and not NOISE.match(re.sub(r"[\W_]+", "", words)):
            # short English words were at times taken for Arabic or Chinese, so it listens once more, for English
            words, language = told(model.say({"temperature": 0, "max_tokens": 200, "messages": [*asked, {"role": "assistant", "content": "language English<asr_text>"}]}))[0], "English"
        if NOISE.match(re.sub(r"[\W_]+", "", words)):      # a cough or a click comes out as "嗯" or "Hmm"
            words = ""
        return {"text": words, "language": language}
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return {"error": f"Tara could not hear that. {exc}"[:300]}
    finally:
        model.busy.release()


def warm() -> dict:
    """Starts the program while the person is still speaking."""
    if tara_files.ready("hear") and model.busy.acquire(blocking=False):
        try:
            model.wake()
        except OSError as exc:
            return {"ok": False, "error": str(exc)[:200]}
        finally:
            model.busy.release()
    return {"ok": True}
