# Status
- Run ID: 20261226-0449-bass-practice-app
- Phase: PLAN APPROVED (revision 5, 2026-12-26). Improvement pass: ON.
- Goal: web app for learning songs on bass guitar. User asked to plan first and not build, and for a project map.
- Worker type: orch-worker (loaded in this session).
- User decisions (2026-12-26): reuse guitar-app code; get audio from YouTube the way guitar-app does; host on workers.dev; don't store audio (saved song list with charts and notes only).
- Git: the user asked for the `main` branch, with automatic commit and push. The orchestrator commits; workers never do.

## Workstreams
| ID | Model | Agent | State | Revisions |
|---|---|---|---|---|
| WS-1 | opus | - | not started | 0 |
| WS-2 | opus | - | not started | 0 |
| WS-3 | opus | - | not started | 0 |
| WS-4 | opus | - | not started | 0 |
| WS-5 | sonnet | - | not started | 0 |

- Needed when WS-2 starts: network access to huggingface.co in this environment.
- Reference clone: `/home/user/fromtheashers/guitar-app` at d914ef4, read-only, public. Re-clone if missing.
