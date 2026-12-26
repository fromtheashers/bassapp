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
