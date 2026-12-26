# Status
- Run ID: 20261226-0449-bass-practice-app
- Phase: PLAN AWAITING APPROVAL, revision 3 (nothing dispatched). The user said "yeah ok" to revision 2 and in the same message moved hosting to workers.dev, which changed the architecture.
- Goal: web app for learning songs on bass guitar. User asked to plan first and not build, and for a project map.
- Worker type: general-purpose (prepend the contract from `.claude/agents/orch-worker.md`, below its frontmatter, to every brief). After a Claude Code restart, use orch-worker.
- User decisions (2026-12-26): reuse guitar-app code; get audio from YouTube the way guitar-app does; host on workers.dev.
- Not yet confirmed by the user: private site behind one passcode; helper on the same Windows PC as guitar-app's; YouTube audio kept in memory only.
- Needed when WS-2 starts: network access to huggingface.co in this environment.
- Reference clone: `/home/user/fromtheashers/guitar-app` at d914ef4, read-only, public. Re-clone if missing.
