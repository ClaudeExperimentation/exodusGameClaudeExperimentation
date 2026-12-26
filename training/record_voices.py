"""Record every line in the game with Kokoro-82M, a small open speech model.

    pip install kokoro-onnx soundfile
    python training/record_voices.py MODEL_DIR

MODEL_DIR holds model_quantized.onnx (as m.onnx) and the voice .bin files from
huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX (Apache 2.0). It needs node
and ffmpeg. Lines that already have a recording are skipped, and recordings of
lines that are gone are removed.
"""
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "static", "exodus")
OUT = os.path.join(ROOT, "voice")
RATE = 24000
PITCH = "asetrate=24000*{0},aresample=24000,atempo=1/{0}"
RADIO = "highpass=f=350,lowpass=f=3200,acompressor=threshold=0.08:ratio=6,"
# voice, speed, ffmpeg filters
CAST = {
    "vesper": ("bf_emma", 0.98, "highpass=f=110,acompressor=threshold=0.15:ratio=3"),
    "narrator": ("bm_george", 0.94, "aecho=0.9:0.5:38:0.12"),
    "exile": ("af_heart", 1.0, "aecho=0.9:0.8:9|14:0.32|0.2,highpass=f=120"),
    "marrow": ("af_heart", 0.93, RADIO + "tremolo=f=5:d=0.12"),
    "echo": ("af_heart", 0.94, "aecho=0.8:0.8:46|90:0.4|0.25,flanger=depth=3:speed=0.3"),
    "scout": ("am_puck", 0.92, PITCH.format(0.86) + ",acrusher=bits=6:mix=0.45,tremolo=f=55:d=0.45"),
    "sentinel": ("bm_fable", 0.93, PITCH.format(0.93) + ",aecho=0.9:0.7:14:0.28"),
    "overseer": ("bm_daniel", 1.0, "highpass=f=180,flanger=depth=2:speed=0.2,aecho=0.9:0.6:22:0.2"),
    "arbiter": ("bm_lewis", 0.9, PITCH.format(0.86) + ",aecho=0.8:0.7:90|170:0.28|0.16"),
    "revenant": ("am_fenrir", 0.92, PITCH.format(0.84) + ",acrusher=bits=8:mix=0.3,aecho=0.9:0.7:18:0.25"),
    "foe": ("am_michael", 0.95, PITCH.format(0.8) + ",acrusher=bits=7:mix=0.35,aecho=0.9:0.7:12:0.3"),
}
SIGNAL_VOICES = ["af_bella", "am_michael", "bf_alice", "am_onyx", "af_sky", "bm_fable"]
CHOIR = ("[0:a]asplit=3[a][b][c];[b]{},adelay=28[b1];[c]{},adelay=47[c1];[a][b1][c1]amix=inputs=3:weights=1 0.8 0.6,"
         "aecho=0.8:0.7:70|130:0.25|0.15").format(PITCH.format(0.79), PITCH.format(1.22))


def speakable(text, who):
    if who == "scout":
        text = text.lower()
    for a, b in (("−", "minus "), ("+", "plus "), ("“", ""), ("”", ""), ("…", ", "), ("—", ", "), ("%", " percent"),
                 ("CPU", "C P U"), ("EM ", "E M "), ("EMP", "E M P"), ("×", "times ")):
        text = text.replace(a, b)
    return re.sub(r"^[\s,.]+|\s+(?=[,.])", "", re.sub(r"\s+", " ", text)).strip()


STATE = {}


def setup(models):
    import onnxruntime as ort
    from kokoro_onnx.tokenizer import Tokenizer
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    STATE.update(session=ort.InferenceSession(os.path.join(models, "m.onnx"), options), tokens=Tokenizer(), models=models, voices={})


def record(job):
    key, who, text = job
    voice, speed, effect = CAST.get(who, (None, 0.95, ""))
    if who == "chorus":
        voice, speed = "af_bella", 0.92
    if who == "signal":
        voice, effect = SIGNAL_VOICES[int(key, 36) % len(SIGNAL_VOICES)], RADIO + "tremolo=f=4:d=0.25,aecho=0.8:0.6:60:0.2"
    style = STATE["voices"].get(voice)
    if style is None:
        style = STATE["voices"][voice] = np.fromfile(os.path.join(STATE["models"], voice + ".bin"), np.float32).reshape(-1, 1, 256)
    # Long passages are read a few sentences at a time.
    parts, now = [], ""
    for s in re.split(r"(?<=[.!?])\s+", speakable(text, who)):
        if now and len(now) + len(s) > 260:
            parts.append(now)
            now = ""
        now = (now + " " + s).strip()
    parts.append(now)
    sound = []
    for part in parts:
        ids = STATE["tokens"].tokenize(STATE["tokens"].phonemize(part, "en-us" if voice[0] == "a" else "en-gb"))[:508]
        y = STATE["session"].run(None, {"input_ids": np.array([[0, *ids, 0]], np.int64), "style": style[len(ids)], "speed": np.array([speed], np.float32)})[0]
        sound += [np.ravel(y), np.zeros(int(RATE * 0.12), np.float32)]
    y = np.concatenate(sound)
    loud = np.flatnonzero(np.abs(y) > 0.012)
    y = y[max(0, loud[0] - 900):loud[-1] + 2400] if len(loud) else y
    path = os.path.join(OUT, key + ".mp3")
    tail = "loudnorm=I=-17:TP=-2:LRA=9,aresample=24000"
    how = ["-filter_complex", CHOIR + "," + tail] if who == "chorus" else ["-af", effect + "," + tail]
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", *how, "-ac", "1", "-b:a", "32k", path], input=y.astype(np.float32).tobytes(), check=True)
    return key, round(len(y) / RATE, 2)


def main():
    code = "import(process.argv[1]).then((m) => console.log(JSON.stringify([...m.allLines()].map(([k, v]) => [k, v.who, v.text]))))"
    lines = json.loads(subprocess.run(["node", "-e", code, "file://" + os.path.realpath(os.path.join(ROOT, "story", "spoken.js"))], capture_output=True, text=True, check=True).stdout)
    index = os.path.join(OUT, "index.json")
    known = json.load(open(index)) if os.path.exists(index) else {}
    known = {k: v for k, v in known.items() if os.path.exists(os.path.join(OUT, k + ".mp3"))}
    wanted = {k for k, _, _ in lines}
    for k in set(known) - wanted:
        os.remove(os.path.join(OUT, k + ".mp3"))
    todo = [x for x in lines if x[0] not in known]
    print(len(lines), "lines,", len(todo), "to record", flush=True)
    done = {k: v for k, v in known.items() if k in wanted}
    with ProcessPoolExecutor(3, initializer=setup, initargs=(sys.argv[1],)) as pool:
        for n, (key, length) in enumerate(pool.map(record, todo), 1):
            done[key] = length
            if n % 50 == 0:
                print(n, flush=True)
    json.dump(dict(sorted(done.items())), open(index, "w"), separators=(",", ":"))
    print("recorded", round(sum(done.values()) / 60, 1), "minutes")


if __name__ == "__main__":
    main()
