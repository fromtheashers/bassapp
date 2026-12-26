"""The Python worker from song file to finished files, with a stand-in for Demucs."""

import io
import json
import os
import subprocess
import sys
from types import SimpleNamespace

import av
import numpy as np
import pytest
import soundfile as sf
import torch
from basslines import bass_line

from bassworker import separate as separation
from bassworker.__main__ import process
from bassworker.decode import BadAudio, decode
from bassworker.tracks import bass_and_backing

SR = 44100
FILES = ["bass.flac", "backing.flac", "harmony.wav", "drums.wav", "bass-notes.json"]
KINDS = {"wav": ("wav", "pcm_s16le"), "mp3": ("mp3", "libmp3lame"), "flac": ("flac", "flac"), "m4a": ("ipod", "aac"), "webm": ("webm", "libopus")}


def song(seconds=6):
    bass, _, _ = bass_line(7, seconds=seconds, bpm=110, bleed=False)
    x = np.arange(len(bass)) / SR
    left, right = 0.15 * np.sin(2 * np.pi * 440 * x), 0.15 * np.sin(2 * np.pi * 554 * x)
    return np.stack([bass + left, bass + right]).astype(np.float32), bass


def pack(sound, kind, rate=SR, layout="stereo"):
    """An audio file of the given kind, made in memory."""
    container, codec = KINDS[kind]
    out = io.BytesIO()
    with av.open(out, "w", format=container) as f:
        stream = f.add_stream(codec, rate=48000 if codec == "libopus" else rate, layout=layout)
        fit = av.AudioResampler(format=stream.codec_context.format, layout=layout, rate=stream.codec_context.sample_rate)
        frame = av.AudioFrame.from_ndarray(np.ascontiguousarray(sound), format="fltp", layout=layout)
        frame.sample_rate, frame.pts = rate, 0
        fifo = av.AudioFifo()
        for part in (*fit.resample(frame), *fit.resample(None)):
            fifo.write(part)
        size = stream.codec_context.frame_size or 1024
        while (part := fifo.read(size, partial=True)) is not None:
            f.mux(stream.encode(part))
        f.mux(stream.encode(None))
    return out.getvalue()


def stand_in(sound, on_progress):
    """Splits off everything under 300 Hz as the bass."""
    on_progress(50)
    spectrum = np.fft.rfft(sound)
    spectrum[:, int(300 * sound.shape[1] / SR) :] = 0
    bass = np.fft.irfft(spectrum, sound.shape[1]).astype(np.float32)
    rest = sound - bass
    return {"bass": bass, "drums": rest * 0.2, "other": rest * 0.8, "vocals": rest * 0}, "cpu", "htdemucs"


def work(data, separate=stand_in):
    out, err = io.BytesIO(), io.StringIO()
    code = process(io.BytesIO(data), out, err, separate=separate)
    lines = [json.loads(line) for line in err.getvalue().splitlines()]
    if code:
        return code, lines, None, None
    head, rest = out.getvalue().split(b"\n", 1)
    head, files = json.loads(head), {}
    for f in head["files"]:
        files[f["name"]], rest = rest[: f["bytes"]], rest[f["bytes"] :]
    assert rest == b""
    return code, lines, head, files


def difference_db(files, original):
    """How far bass + backing is from the original, allowing for one shared gain."""
    total = sum(sf.read(io.BytesIO(files[n]))[0].T for n in ("bass.flac", "backing.flac"))
    gain = (total * original).sum() / (original * original).sum()
    return 10 * np.log10(((total / gain - original) ** 2).sum() / (original**2).sum() + 1e-20)


@pytest.mark.parametrize("kind", KINDS)
def test_every_format_gives_every_file(kind):
    sound, _ = song()
    data = pack(sound, kind)
    code, lines, head, files = work(data)
    assert code == 0
    assert [f["name"] for f in head["files"]] == FILES
    assert (head["version"], head["device"], head["model"]) == (1, "cpu", "htdemucs")
    assert head["duration"] == pytest.approx(6, abs=0.1)
    for name in ("bass.flac", "backing.flac"):
        info = sf.info(io.BytesIO(files[name]))
        assert (info.samplerate, info.channels, info.format) == (SR, 2, "FLAC")
    for name in ("harmony.wav", "drums.wav"):
        info = sf.info(io.BytesIO(files[name]))
        assert (info.samplerate, info.channels, info.format, info.subtype) == (22050, 1, "WAV", "PCM_16")
        assert info.duration == pytest.approx(head["duration"], abs=0.01)
    assert difference_db(files, decode(data)) < -60
    notes = json.loads(files["bass-notes.json"])
    assert set(notes) == {"version", "tuningCents", "notes"} and len(notes["notes"]) > 5
    assert {line["stage"] for line in lines} == {"separating", "listening"}
    assert all(0 <= line["percent"] <= 100 for line in lines)


def test_lossless_files_are_read_exactly():
    sound, _ = song()
    for kind in ("wav", "flac"):
        got = decode(pack(sound, kind))
        assert got.shape == sound.shape
        assert np.abs(got - sound).max() < 1e-4


def test_mono_and_other_sample_rates():
    x = np.arange(3 * 22050) / 22050
    tone = (0.4 * np.sin(2 * np.pi * 110 * x)).astype(np.float32)[None]
    got = decode(pack(tone, "wav", rate=22050, layout="mono"))
    assert got.shape[0] == 2 and got.shape[1] == pytest.approx(3 * SR, abs=50)
    assert np.array_equal(got[0], got[1])


@pytest.mark.parametrize("gain", [0.02, 1.0])
def test_bass_and_backing_add_back_up_even_when_loud_or_quiet(gain):
    sound, bass = song()
    sound = sound / np.abs(sound).max() * gain
    # A bass estimate out of phase in places makes the backing louder than the original.
    estimate = np.stack([bass, bass]) * gain * -0.9
    low, backing = bass_and_backing(sound, estimate)
    files = {"bass.flac": low, "backing.flac": backing}
    assert max(np.abs(sf.read(io.BytesIO(f))[0]).max() for f in files.values()) < 1
    assert difference_db(files, sound) < -60


@pytest.mark.parametrize(
    "data",
    [b"", b"this is not a song " * 500, os.urandom(50_000), pack(song(1)[0], "wav")[:60], pack(song(1)[0], "m4a")[:3000]],
    ids=["empty", "text", "noise", "header only", "cut-off m4a"],
)
def test_bad_audio_gives_a_plain_message(data):
    code, lines, _, _ = work(data)
    assert code == 2
    message = lines[-1]["error"]
    assert "\n" not in message and message.endswith(".") and "Error" not in message


def test_playlists_cannot_point_at_other_files(tmp_path):
    secret = tmp_path / "secret.wav"
    secret.write_bytes(pack(song(1)[0], "wav"))
    for text in (f"#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\n{secret}\n#EXT-X-ENDLIST\n", f"ffconcat version 1.0\nfile '{secret}'\n"):
        with pytest.raises(BadAudio):
            decode(text.encode())


def test_damaged_middle_and_missing_end_still_play():
    data = bytearray(pack(song()[0], "mp3"))
    data[20_000:21_000] = os.urandom(1000)
    assert decode(bytes(data[: len(data) * 3 // 4])).shape[1] > 3 * SR


def test_songs_over_15_minutes_are_refused():
    out = io.BytesIO()
    sf.write(out, np.zeros(16 * 60 * 8000, dtype=np.int16), 8000, format="FLAC")
    with pytest.raises(BadAudio, match="15 minutes"):
        decode(out.getvalue())


def test_silence_has_no_notes():
    code, _, _, files = work(pack(np.zeros((2, 2 * SR), dtype=np.float32), "wav"))
    assert code == 0
    assert json.loads(files["bass-notes.json"])["notes"] == []


# Python can't unhook an audit hook, so it stays in place and is switched on and off.
written = None


def watch_files(event, args):
    if written is not None and event == "open" and isinstance(args[0], (str, bytes, os.PathLike)):
        mode, flags = args[1], args[2] or 0
        if (mode and set("wax+") & set(mode)) or flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT):
            written.append(os.fsdecode(args[0]))


sys.addaudithook(watch_files)


def test_nothing_is_written_to_disk(tmp_path, monkeypatch):
    global written
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("TMPDIR", str(tmp_path))
    data = {kind: pack(song()[0], kind) for kind in KINDS}
    written = []
    try:
        (tmp_path / "probe").write_text("x")
        for each in data.values():
            assert work(each)[0] == 0
        opened = [f for f in written if "__pycache__" not in f and f != os.devnull]
    finally:
        written = None
    assert opened == [str(tmp_path / "probe")]
    assert [p.name for p in tmp_path.rglob("*")] == ["probe"]


def test_uses_the_better_model_on_a_free_card_and_says_which(monkeypatch):
    ran = []
    monkeypatch.setattr(separation, "run", lambda sound, name, device, on_progress: ran.append((name, device)) or {})
    monkeypatch.setattr(separation, "gpu_is_free", lambda: True)
    assert separation.separate(None, None)[1:] == ("cuda", "htdemucs_ft")
    monkeypatch.setattr(separation, "gpu_is_free", lambda: False)
    assert separation.separate(None, None)[1:] == ("cpu", "htdemucs")
    assert ran == [("htdemucs_ft", "cuda"), ("htdemucs", "cpu")]


def test_falls_back_to_the_processor_when_the_card_fails(monkeypatch):
    def run(sound, name, device, on_progress):
        if device == "cuda":
            raise torch.OutOfMemoryError("CUDA out of memory")
        return {}

    monkeypatch.setattr(separation, "run", run)
    monkeypatch.setattr(separation, "gpu_is_free", lambda: True)
    assert separation.separate(None, None)[1:] == ("cpu", "htdemucs")


@pytest.mark.parametrize(
    "available, code, says, free",
    [
        (True, 0, "3, 900, 8192\n", True),
        (True, 0, "85, 900, 8192\n", False),  # a game is running
        (True, 0, "3, 7000, 8192\n", False),  # little memory left
        (True, 1, "", False),
        (True, 0, "[N/A]\n", False),
        (False, 0, "3, 900, 8192\n", False),
    ],
)
def test_checks_that_the_card_is_free(monkeypatch, available, code, says, free):
    monkeypatch.setattr(torch.cuda, "is_available", lambda: available)
    monkeypatch.setattr(separation.subprocess, "run", lambda *a, **k: SimpleNamespace(returncode=code, stdout=says))
    assert separation.gpu_is_free() is free


@pytest.mark.real
def test_real_separation():
    """Needs the models: python -m bassworker download-models, then pytest -m real."""
    sound, _ = song(12)
    data = pack(sound, "wav")
    done = subprocess.run([sys.executable, "-m", "bassworker", "process"], input=data, capture_output=True, cwd=os.path.dirname(os.path.dirname(__file__)))
    assert done.returncode == 0, done.stderr.decode()[-2000:]
    head, rest = done.stdout.split(b"\n", 1)
    head, files = json.loads(head), {}
    for f in head["files"]:
        files[f["name"]], rest = rest[: f["bytes"]], rest[f["bytes"] :]
    assert (head["device"], head["model"]) in {("cpu", "htdemucs"), ("cuda", "htdemucs_ft")}
    assert difference_db(files, decode(data)) < -60
    percents = [json.loads(line)["percent"] for line in done.stderr.splitlines() if b'"separating"' in line]
    assert percents == sorted(percents) and percents[-1] == 100
