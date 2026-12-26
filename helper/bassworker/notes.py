"""Finds the notes in a separated bass track: pitch from pYIN, starts from onsets."""

import librosa
import numpy as np
import scipy.ndimage as ndi
import scipy.signal as sps

SR = 22050
HOP = 110  # 5 ms, for note starts and loudness
PITCH_SR = 11025
PITCH_FRAME = 1024  # 93 ms: over two periods of the lowest B
PITCH_HOP = 110  # 10 ms
FMIN = librosa.midi_to_hz(23) * 2 ** (-0.5 / 12)  # B0, with room for a flat tuning
FMAX = librosa.midi_to_hz(72) * 2 ** (0.5 / 12)  # C5
MIN_NOTE = 0.05  # seconds
QUIET_DB = -34  # below the song's usual bass level: treated as silence
STRONG = 0.27  # a pluck clear enough to split one pitch into two notes
ONSET_LAG = -0.006  # seconds between the measured rise and the true start


def find_notes(bass, sr, on_progress=lambda percent: None):
    """{"tuningCents", "notes"} for a mono bass track (float array at `sr`)."""
    y = librosa.resample(np.asarray(bass, dtype=np.float32), orig_sr=sr, target_sr=SR) if sr != SR else np.asarray(bass, dtype=np.float32)
    length = len(y) / SR
    empty = {"tuningCents": 0, "notes": []}
    if len(y) < SR * 0.1 or float(np.abs(y).max()) < 1e-3:
        return empty
    y = np.pad(y - float(y.mean()), (0, SR // 10))

    level = loudness(y)
    usual = np.percentile(level[level > level.max() - 40], 75)
    quiet = usual + QUIET_DB
    on_progress(5)
    times, midi, voiced = pitch_track(y, lambda p: on_progress(5 + 0.8 * p))
    onsets, strengths = note_starts(y, level, quiet)
    on_progress(90)

    loud = np.interp(times, np.arange(len(level)) * HOP / SR, level)
    tuning = tuning_offset(midi, voiced * (loud > quiet))
    midi = midi - tuning

    spectrum = np.abs(librosa.stft(y, n_fft=8192, hop_length=HOP * 4, win_length=2048))
    notes = []
    for start, end, strength in segments(times, midi, voiced, loud, quiet, onsets, strengths, level, length):
        note = describe(start, end, strength, times, midi, voiced, loud, spectrum, tuning, usual)
        if note:
            notes.append(note)
    notes = tidy(notes)
    on_progress(100)
    return {
        "tuningCents": int(round(tuning * 100)),
        "notes": [
            {"start": round(n["start"], 3), "end": round(min(n["end"], length), 3), "midi": n["midi"], "confidence": round(n["confidence"], 2)}
            for n in notes
            if n["start"] < min(n["end"], length)
        ],
    }


def loudness(y):
    """dB every 5 ms, over 46 ms windows (long enough not to follow a low E's waves)."""
    power = ndi.uniform_filter1d(y.astype(np.float64) ** 2, 1024)[::HOP]
    return 10 * np.log10(power + 1e-10)


def pitch_track(y, on_progress):
    """Times, fractional MIDI pitch and how sure pYIN is that a note sounds, every 10 ms."""
    low = librosa.resample(y, orig_sr=SR, target_sr=PITCH_SR)
    # In pieces of about 30 s with overlap, so progress moves and memory stays small.
    piece, lap = PITCH_HOP * 3000, PITCH_HOP * 50
    f0s, probs = [], []
    starts = range(0, max(1, len(low) - lap), piece)
    for i, a in enumerate(starts):
        first = max(0, a - lap)
        f0, _, prob = librosa.pyin(
            low[first : a + piece + lap], fmin=FMIN, fmax=FMAX, sr=PITCH_SR, frame_length=PITCH_FRAME, hop_length=PITCH_HOP, fill_na=None, max_transition_rate=120
        )
        skip = (a - first) // PITCH_HOP
        last = a + piece >= len(low) - lap
        keep = slice(skip, None if last else skip + piece // PITCH_HOP)
        f0s.append(f0[keep])
        probs.append(prob[keep])
        on_progress(100 * (i + 1) / len(starts))
    f0 = np.concatenate(f0s)
    return np.arange(len(f0)) * PITCH_HOP / PITCH_SR, librosa.hz_to_midi(np.maximum(f0, 1.0)), np.concatenate(probs)


def tuning_offset(midi, weight):
    """How far the player's tuning sits from A440, in semitones (-0.5 to 0.5)."""
    if weight.sum() <= 0:
        return 0.0
    mean = (np.exp(2j * np.pi * midi) * weight).sum()
    return float(np.angle(mean) / (2 * np.pi))


def note_starts(y, level, quiet):
    """Times and strengths (1 = typical for this song) of plucks."""
    S = np.abs(librosa.stft(y, n_fft=1024, hop_length=HOP, win_length=768))
    # Bands on a log scale, so the pluck's click counts as much as the low string.
    edges = np.unique(np.round(np.geomspace(1, 300, 25)).astype(int))
    bands = np.stack([S[a:b].mean(0) for a, b in zip(edges[:-1], edges[1:])])
    ref = np.percentile(bands, 95, axis=1, keepdims=True) + 1e-6
    logs = np.log1p(30 * bands / ref)
    lag = 4  # 20 ms
    rise = np.maximum(0, logs[:, lag:] - logs[:, :-lag]).mean(0)
    rise = np.concatenate([np.zeros(lag // 2), rise, np.zeros(lag - lag // 2)])
    rise = ndi.gaussian_filter1d(rise, 1.0)
    peaks, _ = sps.find_peaks(rise, distance=int(0.05 * SR / HOP))
    peaks = peaks[[level[p : p + 12].max(initial=-200) > quiet for p in peaks]] if len(peaks) else peaks
    if not len(peaks):
        return np.array([]), np.array([])
    heights = rise[peaks]
    # Most peaks are ripples inside held notes, so judge against the clear ones.
    typical = np.median(heights[heights > 0.35 * np.percentile(heights, 98)])
    around = ndi.median_filter(rise, int(0.4 * SR / HOP) | 1)[peaks]
    strengths = (heights - around) / (typical + 1e-9)
    # A pluck also makes the track louder; ripples and faint drum traces don't.
    quick = 10 * np.log10(ndi.uniform_filter1d(y.astype(np.float64) ** 2, 600)[::HOP] + 1e-10)
    growth = np.array([quick[p : p + 10].max() - quick[max(0, p - 10) : p + 3].min() for p in peaks])
    strengths = np.where((growth < 1.0) & (strengths < 0.5), np.minimum(strengths, 0.9 * STRONG), strengths)
    keep = strengths > 0.12
    return peaks[keep] * HOP / SR - ONSET_LAG, strengths[keep]


def segments(times, midi, voiced, loud, quiet, onsets, strengths, level, length):
    """(start, end, onset strength) of each stretch holding one pitch."""
    sounding = (loud > quiet) & (voiced > 0.02)
    smooth = ndi.median_filter(midi, 7)
    strong = strengths > STRONG
    cuts = [(t, s) for t, s in zip(onsets[strong], strengths[strong])]
    # A clear change of pitch starts a note even without a pluck (hammer-ons, slides).
    changes = pitch_changes(times, midi, sounding)
    for t in changes:
        near = [k for k, (c, _) in enumerate(cuts) if abs(c - t) < 0.07]
        if near:
            continue
        weak = np.flatnonzero(np.abs(onsets - t) < 0.07)
        if len(weak):
            k = weak[np.argmax(strengths[weak])]
            cuts.append((float(onsets[k]), float(strengths[k])))
        else:
            cuts.append((float(t), 0.0))
    cuts.sort()
    env_t = np.arange(len(level)) * HOP / SR
    for i, (start, strength) in enumerate(cuts):
        stop = cuts[i + 1][0] if i + 1 < len(cuts) else length
        inside = (env_t >= start) & (env_t < stop)
        if not inside.any():
            continue
        lv = level[inside]
        peak = lv[: int(0.15 * SR / HOP)].max()
        limit = max(quiet, peak - 22)
        # The note ends the first time it stays under the limit for 30 ms.
        after = int(np.argmax(lv))
        low = ndi.minimum_filter1d((lv < limit).astype(int), 6, origin=-3)
        low[:after] = 0
        gone = np.flatnonzero(low)
        end = start + (gone[0] * HOP / SR if len(gone) else stop - start)
        yield start, min(end, stop), strength


def pitch_changes(times, midi, sounding):
    """Moments where the pitch moves to another semitone and stays there."""
    note = np.round(ndi.median_filter(midi, 5)).astype(int)
    out, current, run, candidate = [], None, 0, None
    for i in range(len(note)):
        if not sounding[i]:
            candidate, run = None, 0
            continue
        if current is None or note[i] == current:
            current = note[i]
            candidate, run = None, 0
            continue
        if note[i] == candidate:
            run += 1
        else:
            candidate, run = note[i], 1
        if run >= 6:
            out.append(times[i - run + 1])
            current, candidate, run = candidate, None, 0
    return out


def describe(start, end, strength, times, midi, voiced, loud, spectrum, tuning, usual):
    if end - start < MIN_NOTE:
        return None
    # Skip the pluck itself, whose pitch isn't settled, when the note is long enough.
    lead = min(0.045, 0.35 * (end - start))
    inside = (times >= start + lead) & (times <= end - 0.01)
    if inside.sum() < 2:
        inside = (times >= start) & (times <= end)
        if not inside.any():
            return None
    m, weight = midi[inside], voiced[inside] + 1e-3
    order = np.argsort(m)
    middle = np.searchsorted(np.cumsum(weight[order]), weight.sum() / 2)
    pitch = float(m[order][min(middle, len(m) - 1)])
    steady = float((weight * (np.abs(m - pitch) < 0.6)).sum() / weight.sum())
    pitch = fix_octave(pitch, tuning, spectrum, start + lead, end)
    nearest = int(round(pitch))
    if not 23 <= nearest <= 72:
        return None
    sure = float(np.clip(voiced[inside].mean() * 1.6, 0, 1))
    pluck = float(np.clip(strength / 0.8, 0, 1))
    size = float(np.clip((loud[inside].max() - (usual - 30)) / 20, 0, 1))
    if sure < 0.12 or steady < 0.25:
        return None
    confidence = (0.45 * sure + 0.35 * steady + 0.2 * pluck) * (0.6 + 0.4 * size)
    return {"start": start, "end": end, "midi": nearest, "confidence": confidence, "pluck": strength}


def fix_octave(pitch, tuning, spectrum, start, end):
    """Moves the pitch an octave when the harmonics say pYIN picked the wrong one."""
    a = int(start * SR / (HOP * 4))
    shape = spectrum[:, a : max(a + 1, int(end * SR / (HOP * 4)))].mean(1)
    step = SR / 8192

    def peak(f):
        i = f / step
        w = max(1.0, 0.03 * i)
        return float(shape[max(0, int(i - w)) : int(i + w) + 2].max(initial=0))

    f = 440 * 2 ** ((pitch + tuning - 69) / 12)
    # Harmonics that only exist if the note is really an octave lower.
    between = sum(peak(f * k) for k in (0.5, 1.5, 2.5, 3.5))
    shared = sum(peak(f * k) for k in (1, 2, 3, 4))
    if pitch - 12 >= 22.5 and between > 0.6 * shared:
        return pitch - 12
    # Without any odd harmonics, it is really an octave higher.
    odd = sum(peak(f * k) for k in (1, 3, 5))
    even = sum(peak(f * k) for k in (2, 4, 6))
    if pitch + 12 <= 72.5 and odd < 0.06 * even:
        return pitch + 12
    return pitch


def tidy(notes):
    """Joins fragments of one note and makes sure notes don't overlap."""
    out = []
    for n in notes:
        last = out[-1] if out else None
        if last and n["midi"] == last["midi"] and n["start"] - last["end"] < 0.03 and n["pluck"] < STRONG:
            last["end"] = n["end"]
            continue
        if last and last["end"] > n["start"]:
            last["end"] = n["start"]
        out.append(n)
    return [n for n in out if n["end"] - n["start"] >= MIN_NOTE]
