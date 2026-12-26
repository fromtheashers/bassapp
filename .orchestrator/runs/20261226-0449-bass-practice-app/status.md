# Status
- Run ID: 20261226-0449-bass-practice-app
- Phase: PLAN AWAITING APPROVAL, revision 4 (nothing dispatched). Revision 4 adds a song library stored on the home computer.
- Goal: web app for learning songs on bass guitar. User asked to plan first and not build, and for a project map.
- Worker type: general-purpose (prepend the contract from `.claude/agents/orch-worker.md`, below its frontmatter, to every brief). After a Claude Code restart, use orch-worker.
- User decisions (2026-12-26): reuse guitar-app code; get audio from YouTube the way guitar-app does; host on workers.dev; wants a library that stores the songs.
- Not yet confirmed by the user: private site behind one passcode; helper on the same Windows PC as guitar-app's; library stored on the home computer rather than in Cloudflare R2.
- Needed when WS-2 starts: network access to huggingface.co in this environment.
- Reference clone: `/home/user/fromtheashers/guitar-app` at d914ef4, read-only, public. Re-clone if missing.
