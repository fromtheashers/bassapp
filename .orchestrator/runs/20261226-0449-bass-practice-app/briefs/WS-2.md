RUN: 20261226-0449-bass-practice-app
WORKSTREAM: WS-2: Home helper

OBJECTIVE
Build the program that runs on the user's home computer (probably Windows, maybe with an NVIDIA card) and does what the website can't: fetch a song's audio, separate the bass, detect the bass notes and hand everything to the user's browser.

TASK
In /home/user/bassapp/helper, build a Node server (`helper.mjs`, no npm dependencies) and a Python package (`bassworker/`), with tests, a README and setup scripts for Windows and Mac.

CONTEXT
This follows guitar-app's existing helper closely. The user owns guitar-app and chose this design, including fetching audio from YouTube with yt-dlp for private practice. The site is private, behind a passcode.

Locked decisions
- No audio is ever written to disk: not downloads, uploads, or separated tracks. No temp files. Hold the 3 most recent songs in memory and drop the oldest first.
- Jobs run one at a time, at low process priority. The server listens on 127.0.0.1:47331 and is reached through a free cloudflared quick tunnel. Every minute it calls the site.
- guitar-app's helper may run on the same computer: use different names everywhere (folder `%LOCALAPPDATA%\BassAppHelper`, scheduled task `BassAppHelper`, port 47331) and never touch `ChordWindowHelper`.
- Python 3.13, own virtual environment. Packages: demucs 4.1.0, torch, librosa 1.1.0, soundfile, numpy, av (PyAV, preferred for decoding from memory because it can seek, so M4A files with their index at the end work and no separate ffmpeg is needed), pytest. Pin versions in `requirements.txt`. If PyAV doesn't work out, use ffmpeg over pipes and say so.

Interfaces (fixed: the website is built against these at the same time)
- Pass: `body.signature`, where body = base64url(JSON `{v, exp}`) and signature = base64url(HMAC-SHA256(body)) with the shared token. `exp` is in Unix seconds. `v` is one of: an 11-character YouTube ID `[\w-]{11}`; `upload` (may upload one file); `up:<64 hex sha256>` (get an already uploaded song from memory).
- `POST /jobs {ticket}` -> 200 `{id}`. If that song is in memory or already being prepared, return the existing job. For `up:` not in memory -> 404 with a plain message.
- `POST /uploads` with header `x-pass: <pass for "upload">`, `x-file-name` optional, raw file as the body, 60 MB limit -> 200 `{id, sha256}`.
- `GET /jobs/<id>` -> 202 `{stage, percent}` while working (stages: `waiting`, `fetching`, `separating`, `listening`), 200 `{version: 1, duration, device, model, files: [{name, bytes}]}` when ready, 502 with plain text when it failed, 404 when unknown or dropped. `DELETE /jobs/<id>` cancels a waiting or working job and frees it.
- `GET /jobs/<id>/<name>` -> the file. Can be fetched more than once while in memory.
- `POST /video-info {ticket}` -> `{title, channel, description?, music?: {song?, artist?}, lengthSeconds?}`: port the logic of guitar-app's `src/lib/videoFetch.ts` plus the `embeddedJson` and `musicSection` helpers it uses from `videoInfo.ts`.
- `GET /` -> `ok`. CORS: allow only the configured site's origin (and answer preflight for the headers above); requests with any other Origin get 403.
- To the site: `POST <site>/api/helper/hello`, header `authorization: Bearer <token>`, body `{url, version: 1}`.
- Files: `bass.flac` and `backing.flac` (44.1 kHz stereo; backing = original minus bass, so they add back up to the original; if either would clip, scale both by the same gain), `harmony.wav` (bass + other, no vocals or drums) and `drums.wav` (22,050 Hz mono 16-bit), `bass-notes.json` = `{version: 1, tuningCents, notes: [{start, end, midi, confidence}]}`, times in seconds from the start of the audio, sorted, not overlapping, confidence 0 to 1.
- Node to Python: `python -m bassworker process`; audio bytes on stdin; progress as JSON lines on stderr; on stdout one JSON line `{"version", "duration", "device", "model", "files": [{"name","bytes"}]}` and then the files back to back. Bad audio: exit code 2 and a plain one-line message on stderr as `{"error": "..."}`.
- config.json next to helper.mjs: `{site, token}` plus optional `port`, `publicUrl`, `python`, `cloudflared`, `ytdlp`, `models`.

Audio details
- Model: `htdemucs_ft` when an NVIDIA card is free (reuse guitar-app's `gpu_is_free`), otherwise `htdemucs`. Use Apple's `mps` only if you can justify it; processor is fine on Mac. Report real progress if Demucs offers a callback.
- Note detection: librosa pYIN on the mono bass track, range B0 to about C5, plus onset detection so repeated notes at the same pitch split. Correct octave errors, estimate the overall tuning offset, merge fragments, drop near-silence, trim ends. Confidence should reflect how sure the pitch and onset are. Aim well past the 90% bar, and tune on some generated lines while testing on others with different seeds.
- yt-dlp arguments and limits: as in guitar-app's `download()` (under 15 minutes, 60 MB). Pass the video ID only after it matches the pattern. Never use a shell.

Setup scripts
- `setup.ps1 -Site <address>` and `setup.sh <address>`: install or find Node and Python 3.13, create the virtual environment and install requirements (CUDA build of torch when `nvidia-smi` works: look up the correct current index address for the pinned torch version with WebSearch and state your source; don't guess), download yt-dlp and cloudflared, pre-download both Demucs models, create or keep a random token, register start at sign-in (Scheduled Task on Windows, LaunchAgent on Mac), start it, and open a text file containing the token labelled `HELPER_TOKEN`. Re-running updates everything and keeps the token.
- `README.md`: numbered steps for a careful non-developer: every action, where to click or type, what they should see, plus how to check it is running, update it, stop it and remove it.

Tests
- `node --test helper/test/` for the server, with stub yt-dlp and stub Python programs so no network or model is needed.
- `helper/.venv/bin/python -m pytest helper` for Python, with a stub separator so no model is needed. Mark a real-model test `@pytest.mark.real` and skip it by default.
- Generated bass lines: make them sound plausible (plucked decay, harmonics, light noise), E1 to G3, 60 to 160 BPM, including repeated notes and short rests.

INPUTS
- /home/user/fromtheashers/guitar-app/helper/{helper.mjs,separate.py,setup.ps1,README.md}
- /home/user/fromtheashers/guitar-app/src/lib/{videoFetch,videoInfo}.ts

SCOPE
Writable: `/home/user/bassapp/helper/`
Read-only: everything else. Another worker is building the site in `/home/user/bassapp/src` at the same time: don't touch it.
Permitted special actions: create `helper/.venv` (gitignored) and pip install the listed packages there. No git commit or push. Don't install system packages, and don't run the setup scripts here (syntax-check them only).

OUTPUT
As above. You have a limit of about 60 turns: batch work into few commands.

ACCEPTANCE CRITERIA
1. A song file goes in and every listed file comes back, for WAV, MP3, FLAC, M4A and WebM. Bad audio gives a plain message.
2. `bass.flac` plus `backing.flac` matches the original within -60 dB (allowing for the shared gain).
3. On generated bass lines with known notes (E1 to G3, 60 to 160 BPM), at least 90% of notes are found with the right pitch and start within 50 ms, with no more than 10% extra.
4. It uses `htdemucs_ft` on a free NVIDIA card and `htdemucs` otherwise, and says which.
5. Requests with a missing, expired or forged pass are refused. Only a valid 11-character video ID reaches yt-dlp, with the 15 minute and 60 MB limits.
6. After a YouTube job with a stubbed downloader, and after an upload, a test finds no audio file anywhere on disk (watch the working folder, the helper folder and the temp folder). At most 3 songs are held in memory, oldest dropped first.
7. Setup scripts for Windows and Mac install everything needed, start the helper at sign-in, leave guitar-app's helper untouched, and can be re-run to update.

VERIFICATION
- Both test commands above pass. Report the note-detection scores (found, extra, median start error) on lines not used for tuning.
- Try one real separation: `demucs.pretrained.get_model("htdemucs")`. The model hosts huggingface.co and dl.fbaipublicfiles.com may be blocked here; the orchestrator is asking for access. If blocked, don't work around it: finish everything else and report exactly which check is left, with the command to run it.
- `node --check helper/helper.mjs`, `bash -n helper/setup.sh`; if `pwsh` is missing, say setup.ps1 was not syntax-checked.
- Generate any test media in code; commit no audio files. A test should finish in about a minute.

STOP CONDITIONS
Stop and report BLOCKED if: the packages can't be installed together on Python 3.13; an interface above can't be met. A blocked model download is not a reason to stop.
