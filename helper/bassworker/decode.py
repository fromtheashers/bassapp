"""Turns any common song file, held in memory, into 44.1 kHz stereo sound."""

import io

import av
import numpy as np

SR = 44100
MAX_SECONDS = 15 * 60
# Song files only. Playlist formats are left out: they can point at other files.
FORMATS = "aac,aiff,ape,asf,caf,flac,matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,mp3,ogg,opus,w64,wav,wv"


class BadAudio(Exception):
    """The file can't be used; the message is shown to the person."""


def decode(data):
    """float32 array of shape (2, samples) at 44.1 kHz."""
    if not data:
        raise BadAudio("The file is empty.")
    try:
        container = av.open(io.BytesIO(data), mode="r", options={"format_whitelist": FORMATS})
    except (av.FFmpegError, ValueError):
        raise BadAudio("This file isn't a song the helper can read. Try an MP3, WAV, FLAC or M4A file.") from None
    with container:
        if not container.streams.audio:
            raise BadAudio("This file has no sound in it.")
        stream = container.streams.audio[0]
        resampler = av.AudioResampler(format="fltp", layout="stereo", rate=SR)
        pieces, size = [], 0
        for frame in frames(container, stream):
            for out in resampler.resample(frame):
                pieces.append(out.to_ndarray())
                size += pieces[-1].shape[1]
            if size > (MAX_SECONDS + 5) * SR:
                raise BadAudio("This song is longer than 15 minutes. Pick a single song.")
    if size < SR // 10:
        raise BadAudio("The helper couldn't find any sound in this file. It may be damaged.")
    sound = np.concatenate(pieces, axis=1).astype(np.float32, copy=False)
    if not np.isfinite(sound).all():
        sound = np.nan_to_num(sound, nan=0.0, posinf=0.0, neginf=0.0)
    return sound


def frames(container, stream):
    """Decoded frames, then None. Damaged parts are skipped, as music players do."""
    packets = container.demux(stream)
    while True:
        try:
            packet = next(packets, None)
        except av.FFmpegError:  # the file is cut short: use what came before
            packet = None
        if packet is None:
            break
        try:
            yield from packet.decode()
        except av.FFmpegError:
            continue
    yield None  # empties the resampler
