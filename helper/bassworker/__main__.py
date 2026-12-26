"""python -m bassworker process          a song on stdin, the finished files on stdout
python -m bassworker download-models  fetches the Demucs models once, during set-up

process: progress goes to stderr as JSON lines {"stage", "percent"}. stdout gets one
JSON line describing the files, then the files back to back. Nothing is written to
disk. A song that can't be read ends with exit code 2 and {"error": "..."} on stderr.
"""

import json
import os
import sys


def process(source, out, err, separate=None):
    from .decode import SR, BadAudio, decode
    from .notes import find_notes
    from .tracks import bass_and_backing, small_mono

    if separate is None:
        from .separate import separate

    last = [None]

    def say(stage, percent=0):
        line = {"stage": stage, "percent": int(max(0, min(100, percent)))}
        if line != last[0]:
            last[0] = line
            print(json.dumps(line), file=err, flush=True)

    say("separating")
    try:
        sound = decode(source.read())
    except BadAudio as e:
        print(json.dumps({"error": str(e)}), file=err, flush=True)
        return 2
    stems, device, model = separate(sound, lambda percent: say("separating", percent))
    say("listening")
    bass, backing = bass_and_backing(sound, stems["bass"])
    notes = find_notes(stems["bass"].mean(0), SR, lambda percent: say("listening", percent))
    files = [
        ("bass.flac", bass),
        ("backing.flac", backing),
        ("harmony.wav", small_mono(stems["bass"] + stems["other"])),
        ("drums.wav", small_mono(stems["drums"])),
        ("bass-notes.json", json.dumps({"version": 1, **notes}).encode()),
    ]
    head = {
        "version": 1,
        "duration": round(sound.shape[1] / SR, 3),
        "device": device,
        "model": model,
        "files": [{"name": name, "bytes": len(data)} for name, data in files],
    }
    out.write(json.dumps(head).encode() + b"\n")
    for _, data in files:
        out.write(data)
    out.flush()
    return 0


def download_models():
    from demucs.pretrained import get_model

    from .separate import CPU_MODEL, GPU_MODEL

    for name in (CPU_MODEL, GPU_MODEL):
        print(f"Getting the {name} model...", flush=True)
        get_model(name)
    print("Models ready.")
    return 0


def low_priority():
    """On Windows the helper can only lower the launcher it started, not this process."""
    if sys.platform == "win32":
        import ctypes

        kernel = ctypes.windll.kernel32
        kernel.GetCurrentProcess.restype = ctypes.c_void_p
        kernel.SetPriorityClass(ctypes.c_void_p(kernel.GetCurrentProcess()), 0x40)  # idle


def main(args):
    if args == ["process"]:
        low_priority()
        # The models were fetched during set-up; don't ask the internet about them each time.
        os.environ.setdefault("HF_HUB_OFFLINE", "1")
        out, sys.stdout = sys.stdout.buffer, sys.stderr  # a stray print can't damage the files
        return process(sys.stdin.buffer, out, sys.stderr)
    if args == ["download-models"]:
        return download_models()
    print(__doc__, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
