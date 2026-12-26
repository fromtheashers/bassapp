"""Builds the files the browser gets from the original song and its separated parts."""

import io

import numpy as np
import soundfile as sf
import soxr

SR = 44100
SMALL_SR = 22050


def bass_and_backing(original, bass):
    """Two FLAC files that add back up to the original, sample for sample."""
    peak = max(float(np.abs(bass).max()), float(np.abs(original - bass).max()))
    gain = min(1.0, 0.999 / peak) if peak > 0 else 1.0
    # 16 bits would be too coarse for a very quiet recording.
    bits = 16 if float(np.sqrt(np.mean(original**2))) > 0.02 else 24
    scale = gain * (2 ** (bits - 1) - 1)
    # Subtract after rounding, so rounding can't leave a difference between the two.
    whole = np.rint(original.astype(np.float64) * scale).astype(np.int32)
    low = np.rint(bass.astype(np.float64) * scale).astype(np.int32)
    return encode(low, SR, "FLAC", bits), encode(whole - low, SR, "FLAC", bits)


def small_mono(stereo):
    """22,050 Hz mono WAV for the chord and beat code."""
    mono = soxr.resample(stereo.mean(0), SR, SMALL_SR)
    mono = mono / max(1.0, float(np.abs(mono).max(initial=0)))
    return encode(np.rint(mono * 32767)[None], SMALL_SR, "WAV")


def encode(samples, rate, kind, bits=16):
    top = 2 ** (bits - 1)
    # soundfile takes the sound from the top bits of each 32-bit number.
    pcm = np.clip(samples, -top, top - 1).astype(np.int32) << (32 - bits)
    out = io.BytesIO()
    sf.write(out, pcm.T, rate, format=kind, subtype=f"PCM_{bits}")
    return out.getvalue()
