"""以官网 Interface Sounds 1.0 ZIP 为输入，重建游戏音轨。仅用于美术生产。"""
import argparse
from io import BytesIO
from pathlib import Path
import subprocess
import wave
import zipfile

import imageio_ffmpeg
import numpy as np

RATE = 22050
BEAT = 60 / 96
CUES = {
    "select": "click_002", "board": "pluck_001", "door": "switch_001",
    "arrive": "glass_002", "success": "confirmation_002", "reject": "error_003",
    "undo": "back_002", "hint": "question_002",
}


def wave_bytes(samples):
    stream = BytesIO()
    with wave.open(stream, "wb") as out:
        out.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        out.writeframes((np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes())
    return stream.getvalue()


def garden_theme():
    # 16 小节，拨弦琶音配低音与木管声部。延音绕回起点以便循环。
    track = np.zeros(round(16 * 4 * BEAT * RATE))
    chords = [(50,54,57,61),(47,50,54,57),(43,47,50,54),(45,49,52,55),
              (50,54,57,62),(42,45,49,54),(43,47,50,54),(45,49,52,57)]
    melody = [(69,74,73),(71,69,66),(67,71,74),(73,69,64),
              (66,69,74),(73,69,66),(67,66,62),(64,69,73)]

    def note(at, pitch, beats, gain, voice):
        t = np.arange(round(beats * BEAT * RATE)) / RATE
        phase = 2 * np.pi * 440 * 2 ** ((pitch - 69) / 12) * t
        if voice == "flute":
            signal = np.sin(phase + .015 * np.sin(31 * t)) + .14 * np.sin(2 * phase)
        elif voice == "pluck":
            signal = np.sin(phase) + .38*np.sin(2*phase) + .16*np.sin(3*phase)
        else:
            signal = np.sin(phase) + .2*np.sin(2*phase)
        attack = .055 if voice == "flute" else .009
        decay = {"flute": .9, "pluck": 4.1, "bass": 2.2}[voice]
        env = np.minimum(1, t/attack) * np.exp(-decay*t) * np.minimum(1, (beats*BEAT-t)/.07)
        indices = (round(at*BEAT*RATE) + np.arange(len(t))) % len(track)
        np.add.at(track, indices, gain * env * signal)

    for bar in range(16):
        start = bar * 4
        chord = chords[bar % 8]
        note(start, chord[0]-12, 1.3, .19, "bass")
        note(start+2, chord[2]-12, 1.3, .16, "bass")
        for at, degree in ((.5,1),(1.5,2),(2.5,3),(3.5,2)):
            note(start+at, chord[degree]+12, .85, .093, "pluck")
        for at, pitch, length in zip((0,1.5,2.75), melody[bar % 8], (1.12,.8,.92)):
            if bar % 4 != 3 or at == 0:
                octave = 12 if bar >= 8 and bar % 4 == 2 else 0
                note(start+at, pitch+octave, length, .092, "flute")
    return .85 * (track + .13*np.roll(track, round(.16*RATE)) + .065*np.roll(track, round(.27*RATE)))


def generate(archive):
    target = Path(__file__).resolve().parents[2] / "assets/resources/audio"
    target.mkdir(exist_ok=True)

    def encode(data, fmt, name):
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-loglevel", "error", "-y",
                        "-f", fmt, "-i", "pipe:0", "-map_metadata", "-1", "-ac", "1",
                        "-ar", str(RATE), "-b:a", "64k", str(target / (name+".mp3"))],
                       input=data, check=True)

    with zipfile.ZipFile(archive) as pack:
        for name, source in CUES.items():
            encode(pack.read("Audio/"+source+".ogg"), "ogg", name)
    encode(wave_bytes(garden_theme()), "wav", "garden-theme")
    t = np.arange(round(.55*RATE)) / RATE
    wheels = np.convolve(np.random.default_rng(724).normal(size=len(t)), np.ones(24)/24, "same")
    motor = np.sin(2*np.pi*(70*t+65*t*t))
    encode(wave_bytes((.12*motor+.23*wheels)*np.sin(np.pi*t/.55)**1.4), "wav", "depart")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path, help="Kenney Interface Sounds 1.0 ZIP")
    generate(parser.parse_args().archive)
