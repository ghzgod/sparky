"""Cuts the cattle's voices from the field recordings (see CREDITS.md) into public/sounds/cattle.m4a and cattle.json.
usage: python3 tools/build_cattle_sounds.py FOLDER_WITH_THE_MP3s   (freesound previews named by their numbers)
The file starts with the same marker click as the other sprites, so the page can measure the decoder's lead."""
import json, subprocess, sys
import numpy as np

RATE, CLICK = 32000, 0.0505
# name -> (recording, from, to, loudness); moo is a cow, bawl a calf, bellow the bull
TAKES = [
    ('moo', '163727', 0.2, 2.45, 0.8), ('moo', '513565', 3.6, 4.85, 0.75), ('moo', '117795', 1.2, 3.1, 0.75),
    ('moo', '117795', 31.55, 33.6, 0.75), ('moo', '181955', 0.3, 1.6, 0.75), ('moo', '181955', 12.45, 13.5, 0.7),
    ('bawl', '860984', 0.55, 1.62, 0.8), ('bellow', '827111', 0.55, 2.75, 0.85),
]

def read(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(RATE), '-af', 'highpass=f=70', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()

out = np.zeros(int(0.2 * RATE), np.float32)
out[round(CLICK * RATE)] = 0.9
sprite, loaded = {}, {}
for name, rec, a, b, peak in TAKES:
    s = loaded.setdefault(rec, read(f'{sys.argv[1]}/{rec}.mp3'))[int(a * RATE):int(b * RATE)].copy()
    s *= peak / np.abs(s).max()
    fade_in, fade_out = int(0.04 * RATE), int(0.12 * RATE)
    s[:fade_in] *= np.linspace(0, 1, fade_in)
    s[-fade_out:] *= np.linspace(1, 0, fade_out)
    sprite.setdefault(name, []).append([round(len(out) / RATE, 4), round(len(s) / RATE, 4)])
    out = np.concatenate([out, s, np.zeros(int(0.1 * RATE), np.float32)])
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'aac', '-b:a', '64k', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', 'public/sounds/cattle.m4a'], input=out.tobytes(), check=True)
json.dump({'sprite': sprite}, open('public/sounds/cattle.json', 'w'), separators=(',', ':'))
print(len(out) / RATE, 's', sprite)
