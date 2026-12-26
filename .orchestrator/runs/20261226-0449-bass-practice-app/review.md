# Review

## Wave 1, 2026-12-26 (checks re-run by the orchestrator)

### WS-1 Foundation: ACCEPTED
| # | Result | Evidence |
|---|---|---|
| 1 | Pass | Six of the seven copied test files match guitar-app's apart from imports; `ytErrors.test.ts` differs by the two reworded lines the brief allows. |
| 2 | Pass | The import search finds nothing. |
| 3 | Pass | Worker 18.8 kB compressed; largest static file 14.8 MB. |
| 4 | Pass | 90 tests; also created, read, listed, changed and deleted a song with curl on a local database. |
| 5 | Pass | Signed out, a forged cookie and another site's request are all refused; the 11th wrong passcode gets 429. |
| 6 | Pass | test, lint, typecheck, build and audit all exit 0. Pages have no console errors or sideways scroll at 390 and 1440 px. |

Carried forward: CPU time against the 10 ms limit is unmeasured; first deploy without a `database_id` is untested; the chord
model has not run in the built site. The look is replaced by the design the user picks.

### WS-2 Home helper: ACCEPTED, except criterion 7
| # | Result | Evidence |
|---|---|---|
| 1-3 | Pass | 31 Python tests, including 519 generated notes (99.4% found, none extra); the real-model test passes. |
| 4 | Pass, simulated | No NVIDIA card here. |
| 5-6 | Pass | 18 Node tests; pass, origin and size checks read in the code. |
| 7 | Not proven | `setup.ps1` now parses with no syntax errors in PowerShell 7 and both scripts read correctly, but neither has run on a real computer. The CUDA download address is unconfirmed. |

Fixed by the orchestrator: `.gitignore` now covers the helper's password, models and programs in `helper/`.

Risks to settle on the user's computer: a real YouTube download, the tunnel, setup, and separation quality on 3 real songs
(the worker found 15% and 53% of the notes on two of six generated mixes).

For WS-5: the helper may turn both tracks down by the same amount, so "With bass" can be slightly quieter than the original.

## Wave 2, 2026-12-26 (checks re-run by the orchestrator)

Whole project: 161 tests, lint, types and build pass. Only each worker's own files changed.

### WS-3 Bass engine: ACCEPTED
| # | Result | Evidence |
|---|---|---|
| 1 | Pass | Own test: in-range notes placed, out-of-range ones flagged and kept, a user's position kept. |
| 2 | Pass | Fixture tabs read like normal bass fingering. Not absolute on random jumpy lines (62 of 9,300 moves), which the criterion allows. |
| 3 | Pass | Own test on a 16-bar song with uneven times: fills start on beat 3 or 4, end with the bar and don't overlap. Worker's property test covers 720 songs. |
| 4 | Pass | Same input gives the same fills. |
| 5 | Pass | Every fill note's string and fret matches its pitch; the speed test is in the suite. |

### WS-5 Library and import: ACCEPTED
| # | Result | Evidence |
|---|---|---|
| 1 | Pass | 15 of 15 browser checks re-run with the helper stubbed; a real file through the real helper took 28 s and gave the right key, chords and notes. |
| 2 | Pass | Same run. |
| 3 | Pass | Same run, helper marked as last seen in 1970. |
| 4 | Pass | The only match in the built files is the name SITE_PASSCODE in a set-up message, no value. |
| 5 | Pass | Same run. |
| 6 | Pass, unit test only | |
| 7 | Pass, untested | Read in full; the first deploy can only be proven on the user's account. |
| 8 | Pass | Screens viewed at 1440 and 390 px. The inspector's one failure is the solid pedal edge that DESIGN.md asks for. |

Known gap: the browser's Back button doesn't warn about unsaved edits, but the unsaved text is kept and offered again.

## Wave 3, 2026-12-26 (checks re-run by the orchestrator)

### WS-4 Practice screen: ACCEPTED, with one fix by the orchestrator
| # | Result | Evidence |
|---|---|---|
| 1 | Pass | Sound measurements re-run, no missed clicks; both tracks share one node, so they can't drift. Worker measured 0.02 ms after 3 minutes. |
| 2, 3, 7, 8 | Pass | 38 of 38 behaviour checks re-run. Fills: plucked bass sounds and the recorded bass drops out; silent with no bass. |
| 4 | Fail, then pass | A fix was lost if the user left at once and saved in the chart editor, which had opened the old notes. Fixed in `shared/api.ts` (opening a song waits for its save), with tests; the same browser scenario now keeps it. |
| 5, 9 | Pass | Viewed at 1440, 390 and 360 px beside the mock. |
| 6 | Pass | At 100% the recording is played untouched. |

The worker's open question, the site refusing the helper's address, was its test's plain `http` address: with `https` the
helper's own report is accepted and saved. Not judged by ear: nobody has listened to slowed-down sound yet.

## Phase 5, 2026-12-26: whole app
A generated 65-second song with a verse and a chorus was added through the production build and the real helper, then practised
without leaving the browser: right title, artist, key (G), tempo (120), all four sections and all 32 chords, 127 of 128 notes,
3 fills, sound loaded, slowed and looped, and it opened again with sound. No other site was contacted. 55 seconds in all.

| Success criterion | Result |
|---|---|
| 1 link or file to finished song | Met for files with the real helper. Met for links with a stand-in helper only; YouTube blocks cloud servers |
| 2 current and next note, chart follows | Met: 10 of 10 samples in each of 5 situations |
| 3 bass switch without a gap; full song like the original | Met |
| 4 50 to 100% at pitch, any section loops | Met by measurement; not yet judged by ear |
| 5 fills at three levels, seen and heard | Met |
| 6 title and artist from YouTube; Spotify optional | Met with stand-ins; no real Spotify keys tried |
| 7 no audio stored | Met: nothing on disk in the helper's tests, nothing in browser storage, no audio field in the database |
| 8 free plan at workers.dev, passcode | Fits the limits and works in the local Workers runtime; not deployed, and processing time is unmeasured |
| 9 tests, lint, build, audit | Met: 192 site tests, 18 helper tests and 31 Python tests |
