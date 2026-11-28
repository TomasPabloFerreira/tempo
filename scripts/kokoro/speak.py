import io
import re
import sys
import wave

from kokoro_onnx import Kokoro
from langdetect import DetectorFactory, LangDetectException, detect_langs
import numpy as np

DetectorFactory.seed = 0
text, locale = sys.argv[1:]
voices = {
    "en": ("af_heart", "en-us"), "es": ("ef_dora", "es"),
    "fr": ("ff_siwis", "fr-fr"), "it": ("if_sara", "it"),
    "pt": ("pf_dora", "pt-br"), "hi": ("hf_alpha", "hi"),
}
language = locale.split("-")[0].lower()
try:
    candidates = detect_langs(text)
    if candidates and candidates[0].prob >= 0.8:
        language = candidates[0].lang
except LangDetectException:
    pass
voice, phonemes = voices.get(language, voices.get(locale.split("-")[0], voices["en"]))
pieces = {
    "en": ["king", "queen", "rook", "bishop", "knight"],
    "es": ["rey", "dama", "torre", "alfil", "caballo"],
}
if language in pieces:
    names = dict(zip("KQRBN", pieces[language]))
    def speak_move(match):
        piece, capture, square = match.groups()
        action = (" captura en " if capture else " a ") if language == "es" else (" takes " if capture else " to ")
        return names[piece] + action + square[0] + " " + square[1]
    text = re.sub(r"\b([KQRBN])(x?)([a-h][1-8])\b", speak_move, text)
    text = re.sub(r"\b([a-h])([1-8])\b", r"\1 \2", text)
model = Kokoro("kokoro-v1.0.int8.onnx", "voices-v1.0.bin")
samples, rate = model.create(text, voice=voice, lang=phonemes)
audio = io.BytesIO()
with wave.open(audio, "wb") as output:
    output.setparams((1, 2, rate, 0, "NONE", ""))
    output.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
sys.stdout.buffer.write(audio.getvalue())
