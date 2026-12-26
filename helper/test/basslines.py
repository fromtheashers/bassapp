"""Generated bass lines with known notes, and the score used to judge detection.

The sound is a plucked string: harmonics that die away faster the higher they are,
slightly stretched as on a real string, a short pick or finger noise at the start, a
damped release, and light background noise. Every line gets its own tone, tuning,
tempo, playing strength and note lengths from its seed.
"""

import numpy as np

E1, G3 = 28, 55


def bass_line(seed, seconds=24.0, sr=44100, bpm=None, bleed=None):
    """Returns (mono float32 audio, [(start, end, midi)], details)."""
    rng = np.random.default_rng(seed)
    bpm = float(rng.uniform(60, 160)) if bpm is None else float(bpm)
    bleed = bool(rng.random() < 0.5) if bleed is None else bleed
    beat = 60 / bpm
    cents = float(rng.uniform(-25, 25))
    notes, t = [], 0.3
    scale = np.array([0, 2, 3, 5, 7, 9, 10])
    root = int(rng.integers(E1, E1 + 12))
    pitch = root
    # Sixteenths only where a bass player would use them.
    lengths, odds = [0.5, 1.0, 1.5, 2.0], [0.55, 0.3, 0.08, 0.07]
    if bpm < 112:
        lengths, odds = [0.25, 0.5, 1.0, 1.5, 2.0], [0.15, 0.47, 0.25, 0.06, 0.07]
    while t < seconds - 2.2 * beat - 0.3:
        length = float(rng.choice(lengths, p=odds)) * beat
        kind = rng.random()
        if kind < 0.12:  # a short rest
            t += min(length, beat)
            continue
        if kind >= 0.40:  # otherwise (28%) the same pitch again
            if rng.random() < 0.15:
                pitch = int(rng.integers(E1, G3 + 1))
            else:
                pitch = root + int(rng.choice(scale)) + 12 * int(rng.integers(0, 2))
            pitch = min(max(pitch, E1), G3)
        start = t + float(rng.normal(0, 0.004))
        held = length * float(rng.uniform(0.6, 0.98))
        notes.append((start, start + held, pitch))
        t += length

    out = np.zeros(int(seconds * sr))
    bright = rng.uniform(0.9, 1.9)  # how fast the harmonics fall off
    fundamental = rng.uniform(0.35, 1.0)  # small amps and some basses have a weak one
    where = rng.uniform(0.1, 0.3)  # plucking position along the string
    stretch = rng.uniform(1e-5, 8e-5)
    for start, end, midi in notes:
        f = 440 * 2 ** ((midi - 69 + cents / 100 + rng.normal(0, 0.03)) / 12)
        n = int((end - start + 0.03) * sr)
        x = np.arange(n) / sr
        tone = np.zeros(n)
        life = rng.uniform(0.7, 1.6) * (41.2 / f) ** 0.3
        for h in range(1, int(min(30, 5000 / f)) + 1):
            amp = abs(np.sin(np.pi * h * where)) / h**bright * (fundamental if h == 1 else 1)
            tone += amp * np.exp(-x * (1 + 0.35 * h) / life) * np.sin(2 * np.pi * f * h * np.sqrt(1 + stretch * h * h) * x + rng.uniform(0, 6.28))
        tone /= np.sqrt(np.mean(tone[: int(0.1 * sr)] ** 2)) + 1e-9
        attack = np.minimum(1, x / rng.uniform(0.002, 0.008))
        release = np.clip((end - start + 0.03 - x) / 0.03, 0, 1)
        pluck = np.convolve(rng.normal(0, 1, n), np.ones(12) / 12, "same") * np.exp(-x / 0.006) * rng.uniform(0.1, 0.6)
        sound = (tone * attack * release + pluck) * rng.uniform(0.55, 1.0)
        i = int(start * sr)
        out[i : i + n] += sound[: len(out) - i]
    out += rng.normal(0, 0.006, len(out))
    if bleed:  # faint drums left behind by separation
        for k in range(int(seconds / beat)):
            i, n = int(k * beat * sr), int(0.12 * sr)
            x = np.arange(n) / sr
            hit = np.sin(2 * np.pi * (50 * x + 1.2 * (1 - np.exp(-x * 40)))) if k % 2 == 0 else rng.normal(0, 0.5, n)
            out[i : i + n] += (0.05 * hit * np.exp(-x / 0.04))[: len(out) - i]
    out *= 0.5 / np.abs(out).max()
    return out.astype(np.float32), notes, {"bpm": bpm, "cents": cents, "bleed": bleed}


def score(truth, found, within=0.05):
    """(share found, extra per true note, start errors): right pitch, start within 50 ms."""
    left = list(found)
    errors = []
    for start, _, midi in truth:
        near = [n for n in left if n["midi"] == midi and abs(n["start"] - start) <= within]
        if near:
            best = min(near, key=lambda n: abs(n["start"] - start))
            left.remove(best)
            errors.append(best["start"] - start)
    return len(errors) / len(truth), len(left) / len(truth), errors
