"""Note detection, scored on generated lines that were not used for tuning."""

import numpy as np
from basslines import bass_line, score

from bassworker.notes import find_notes

SR = 44100
TUNING_SEEDS = range(0, 32)  # used while writing notes.py; never tested on
TEST_SEEDS = range(1000, 1014)


def test_finds_the_notes_of_unseen_lines(capsys):
    assert not set(TEST_SEEDS) & set(TUNING_SEEDS)
    total = found = extra = 0
    errors = []
    tempos = np.linspace(60, 160, len(TEST_SEEDS))
    for seed, bpm in zip(TEST_SEEDS, tempos):
        audio, truth, details = bass_line(seed, seconds=20, bpm=bpm)
        result = find_notes(audio, SR)
        share, more, errs = score(truth, result["notes"])
        total += len(truth)
        found += share * len(truth)
        extra += more * len(truth)
        errors += errs
        assert share >= 0.9 and more <= 0.1, f"line {seed} at {bpm:.0f} BPM: found {share:.0%}, extra {more:.0%}"
        assert abs(result["tuningCents"] - details["cents"]) < 10
    with capsys.disabled():
        print(f"\n{total} notes: found {found / total:.1%}, extra {extra / total:.1%}, median start error {1000 * np.median(np.abs(errors)):.1f} ms")
    assert found / total >= 0.95 and extra / total <= 0.05


def test_result_is_sorted_and_does_not_overlap():
    audio, _, _ = bass_line(1100, seconds=12)
    notes = find_notes(audio, SR)["notes"]
    assert len(notes) > 5
    for a, b in zip(notes, notes[1:]):
        assert a["end"] <= b["start"]
    for n in notes:
        assert 0 <= n["start"] < n["end"] <= 12
        assert isinstance(n["midi"], int) and 0 <= n["confidence"] <= 1


def test_covers_the_whole_range():
    """B0 to C5, one note each half second."""
    pitches = list(range(23, 73, 3))
    x = np.arange(int(0.42 * SR)) / SR
    audio = np.zeros(int((len(pitches) * 0.5 + 0.5) * SR), dtype=np.float32)
    for k, midi in enumerate(pitches):
        f = 440 * 2 ** ((midi - 69) / 12)
        tone = sum(np.sin(2 * np.pi * f * h * x) / h for h in range(1, 12)) * np.exp(-2 * x) * np.minimum(1, x / 0.005) * np.clip((0.42 - x) / 0.02, 0, 1)
        i = int((0.2 + k * 0.5) * SR)
        audio[i : i + len(x)] += 0.3 * tone.astype(np.float32)
    assert [n["midi"] for n in find_notes(audio, SR)["notes"]] == pitches


def test_unsure_notes_get_lower_confidence():
    rng = np.random.default_rng(5)
    audio, _, _ = bass_line(1101, seconds=12, bleed=False)
    clear = find_notes(audio, SR)["notes"]
    noisy = find_notes(audio + rng.normal(0, 0.12, len(audio)).astype(np.float32), SR)["notes"]
    assert np.mean([n["confidence"] for n in noisy]) < np.mean([n["confidence"] for n in clear]) - 0.05
