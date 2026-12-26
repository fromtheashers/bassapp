STATUS: PARTIAL
The helper is built and all its tests pass. Neither setup script has been run, `setup.ps1` was not even syntax-checked (no `pwsh` here), and nothing has run on a real NVIDIA card.

DELIVERABLES
- /home/user/bassapp/helper/helper.mjs: Node server with passes, job queue, 3-song memory, yt-dlp, `/video-info`, tunnel and the once-a-minute site call. No npm packages.
- /home/user/bassapp/helper/bassworker/: Python worker (`__main__.py`, `decode.py`, `separate.py`, `tracks.py`, `notes.py`). PyAV worked for decoding from memory, so ffmpeg is not needed.
- /home/user/bassapp/helper/requirements.txt: demucs 4.1.0, torch 2.16.0, librosa 1.1.0, soundfile 0.14.0, numpy 2.5.5, av 19.1.0, pytest 9.2.0. They install together on Python 3.13; `pip check` is clean.
- /home/user/bassapp/helper/setup.ps1, setup.sh, README.md
- /home/user/bassapp/helper/test/ and pytest.ini: 18 Node tests, 31 Python tests, 1 real-model test (skipped by default), stubs and the bass line generator.

ACCEPTANCE CRITERIA
1. Every listed file comes back for WAV, MP3, FLAC, M4A and WebM, and bad audio gives a plain message: MET. Evidence: `test_every_format_gives_every_file[...]` for all five (stand-in separator), and `test_bad_audio_gives_a_plain_message` (empty, text, noise, header only, cut-off M4A).
2. `bass.flac` + `backing.flac` within -60 dB: MET. Evidence: -102 to -104 dB with the real `htdemucs` on three generated mixes. Also asserted for all five formats, a clipping case and a very quiet song.
3. Note detection: MET on clean generated lines. Evidence: see MEASUREMENTS. It drops when Demucs puts the bass in the wrong track; see OPEN ISSUES 1.
4. `htdemucs_ft` on a free NVIDIA card, `htdemucs` otherwise, and says which: MET by tests with a simulated card. Evidence: selection, busy-card and card-failure tests pass. `htdemucs_ft` also loaded and ran here, on the processor only.
5. Missing, expired or forged passes refused; only a valid video ID reaches yt-dlp, with the limits: MET. Evidence: Node tests 8, 9, 10, 11 and 12.
6. No audio on disk, at most 3 songs, oldest dropped first: MET. Evidence:
   - Node test 17 watches the working, helper and temp folders during a YouTube job, an upload and a cancelled job.
   - `test_nothing_is_written_to_disk` hooks every file Python opens for writing (stand-in separator).
   - After one upload through the real helper and `htdemucs`, a search for new files over 100 KB found only Claude Code's own log.
   - Node tests 14 and 15 cover the 3-song limit.
7. Setup scripts: NOT VERIFIED. Both are written to meet every point, but the brief said not to run them. `setup.sh` passes `bash -n`.

MEASUREMENTS
No baseline was given. Note detection was tuned on seeds 0-31 only. Correct means right pitch and start within 50 ms.

| Lines not used for tuning | Notes | Found | Extra | Median start error | Worst line |
|---|---|---|---|---|---|
| Test suite (seeds 1000-1013, 60 to 160 BPM) | 519 | 99.4% | 0.0% | 1.5 ms | at least 90% (asserted) |
| Seeds 1000-1031 | 1269 | 99.5% | 0.0% | 1.5 ms | 95.1% |
| Seeds 2000-2031, final code | 1545 | 99.1% | 0.0% | 1.7 ms | 95.6% |

The first row's command is the pytest one below. The other two used a throwaway script outside the repo.

Speed: 30 s of audio took about 26 s here, using 2 of 4 processor cores and including model loading.

VERIFICATION RUN
- `node --test helper/test/` (from /home/user/bassapp): 18 pass, 0 fail, 4 s.
- `helper/.venv/bin/python -m pytest helper`: 31 passed, 1 deselected, 36 s.
- `helper/.venv/bin/python -m pytest helper -m real`, with `TORCH_HOME` and `HF_HOME` pointing at the downloaded models: 1 passed, 17 s.
- `demucs.pretrained.get_model("htdemucs")`: loaded. The Hugging Face download failed because **`cas-server.xethub.hf.co`** is still blocked (HTTP 403). Demucs then used its built-in fallback to dl.fbaipublicfiles.com.
- `python -m bassworker download-models`: both models fetched. I set `HF_HUB_OFFLINE=1` to go straight to that fallback.
- `node --check helper/helper.mjs` and `bash -n helper/setup.sh`: both pass.
- `setup.ps1`: not syntax-checked.
- Not tested: a real YouTube download, real cloudflared, Windows, macOS.

FILES CHANGED
- Only new files under /home/user/bassapp/helper/, plus the gitignored `.venv`. Nothing committed or pushed.

ASSUMPTIONS
- CUDA build is `https://download.pytorch.org/whl/cu132`.
  - The compatibility table in https://github.com/pytorch/pytorch/blob/main/RELEASE.md lists CUDA 13.2 as stable for torch 2.16.
  - The exact address came from search results for https://github.com/pytorch/test-infra/pull/9820. I could not open it, because pytorch.org and download.pytorch.org are blocked here.
  - Cards older than the GTX 16 and RTX series are not supported by this build and fall back to the processor.
- `percent` is per stage, and stays 0 while fetching.
- "3 songs in memory" includes songs being prepared or uploaded, so a 4th request at once gets 503 with a plain message. Asking for a song again makes it the most recent.
- An upload pass works once. A failed upload can reuse it.
- DELETE also drops a finished song.
- Uploads also have the 15-minute limit, to protect memory.
- YouTube failures return yt-dlp's own text, so guitar-app's `ytErrors.ts` can explain them.
- Mac uses the processor and needs an Apple chip, because torch no longer supports Intel Macs. `setup.sh` says so and stops.
- Very quiet songs use 24-bit FLAC, because 16-bit missed -60 dB.

OPEN ISSUES / QUESTION FOR ORCHESTRATOR
1. **Real separation is the weak point.** I ran `htdemucs` on six generated mixes (artificial bass, drums and chords). Notes found were 100%, 89%, 15%, 98%, 100% and 53%. In the two worst, most of the bass never reached the bass track (30 to 50 dB down for long stretches), so there was little to detect. My guess is that artificial sounds confuse Demucs, but that is unproven. The planned check with 3 real songs matters.
2. **Setup needs a first real run on the user's computer.** `setup.ps1` is the riskier one.
3. **For WS-5:** if either track would clip, both are turned down by the same amount, and the fixed format has no field to say so. "Full song" can then be slightly quieter than the original.
4. **When you commit:** `.claude/codebase-index/INDEX.md` needs its helper entries updated. It is outside my writable paths.
