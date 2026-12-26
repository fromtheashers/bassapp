"""Splits a song into bass, drums, other and vocals with Demucs."""

import os
import subprocess
import sys

import numpy as np
import torch

SR = 44100
GPU_MODEL = "htdemucs_ft"  # four specialised models: better, four times the work
CPU_MODEL = "htdemucs"


def separate(sound, on_progress):
    """({name: stereo array}, "cuda" or "cpu", model name) for a (2, samples) array."""
    if gpu_is_free():
        try:
            return run(sound, GPU_MODEL, "cuda", on_progress), "cuda", GPU_MODEL
        except RuntimeError as e:  # out of graphics memory, or a card this torch can't use
            print(f"The graphics card couldn't do it, using the processor: {str(e).splitlines()[0]}", file=sys.stderr)
            torch.cuda.empty_cache()
    return run(sound, CPU_MODEL, "cpu", on_progress), "cpu", CPU_MODEL


def run(sound, name, device, on_progress):
    from demucs.apply import apply_model
    from demucs.pretrained import get_model

    if device == "cpu":
        # Leave cores free so the computer stays usable while a song is separated.
        torch.set_num_threads(max(1, (os.cpu_count() or 2) // 2))
    model = get_model(name)
    model.eval()
    wav = torch.from_numpy(sound)
    ref = wav.mean(0)
    mean, std = ref.mean(), ref.std() + 1e-8
    length = wav.shape[-1]

    def progress(info):
        if info.get("state") == "end":
            part = min(1.0, (info["segment_offset"] + SR * 5.85) / length)
            on_progress(100 * (info["model_idx_in_bag"] + part) / info["models"])

    with torch.inference_mode():
        stems = apply_model(model, ((wav - mean) / std)[None], device=device, shifts=0, split=True, overlap=0.25, callback=progress)[0]
        # The offset belongs to the whole song, so share it out between the four parts.
        stems = (stems.cpu() * std + mean / len(model.sources)).numpy()
    return dict(zip(model.sources, stems))


def gpu_is_free(min_free_mb=3500):
    """Use the graphics card only when nothing else (a game, say) is busy on it."""
    if not torch.cuda.is_available():
        return False
    try:
        # Ask the driver, not PyTorch: on Windows PyTorch can't see what a game is using.
        out = subprocess.run(
            ["nvidia-smi", "--query-gpu=utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if out.returncode != 0:
            return False
        busy, used, total = (int(v) for v in out.stdout.splitlines()[0].split(","))
        return busy < 30 and total - used >= min_free_mb
    except Exception:
        return False
