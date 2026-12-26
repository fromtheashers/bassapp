RUN: 20261226-0449-bass-practice-app
WORKSTREAM: IMP-3: Show the keys

OBJECTIVE
The practice screen can be worked entirely from the keyboard, or from a foot pedal that sends key presses, but nothing tells the user.

TASK
1. In the Chart panel (`ChartPanel.tsx`), add a section "Keys" at the end of the side column, before "Edit this song": a compact list of key and action, then one line: "A foot pedal that sends key presses can use these too."
   Space: play or pause. 1: change the bass. 2: slower. 3: faster. 4: loop this section. 5: change the fills. Left and right arrows: back or forward a bar. Up and down arrows, when paused: next or previous note. Check each against `onKey` in `Practice.tsx`, which is right if this list differs.
2. Add `aria-keyshortcuts` to the matching controls in `Pedals.tsx`.
Use real `<kbd>` elements, styled as small keys with DESIGN.md's tokens. Hide the section on devices whose main pointer is touch and that can't hover (`@media (hover: none) and (pointer: coarse)`), because phones have no keys to press.

CONTEXT
Private web app for learning songs on bass guitar: React 19, TypeScript, CSS modules, vitest, alias `@/` = `src/`. All parts are built, tested and accepted. Keep behaviour the same apart from this change. `DESIGN.md` holds the design rules: colour only for strings, plain short wording in sentence case, controls look like pedals or keys, no decoration.
Two other small changes are being made at the same time in other files. Don't touch files outside your list.
Read `.claude/codebase-index/INDEX.md` first.

INPUTS
- src/client/practice/{ChartPanel.tsx,ChartPanel.module.css,Pedals.tsx,Practice.tsx}, src/client/styles.css, DESIGN.md

SCOPE
Writable: `src/client/practice/ChartPanel.tsx`, `src/client/practice/ChartPanel.module.css`, `src/client/practice/Pedals.tsx`
Read-only: everything else
Permitted special actions: run a local server on port 5193 (`/tmp/claude-0/s/572774142280/scratchpad/ws4/lib.cjs` shows how to sign in, add a test song and stand in for the helper; set `BASE`, copy it to your folder if you need changes, and run scripts with `NODE_PATH=/usr/local/lib/node_modules_global`). `.dev.vars` already exists with a test passcode: leave it in place, and stop it afterwards by process id. Scratch files only in `/tmp/claude-0/s/572774142280/scratchpad/imp/3/`. No commit, push, install or deploy.

OUTPUT
The change, plus screenshots of the open Chart panel at 1440x900, 1280x720 and 820x1180, scrolled to the list, in your scratch folder. Look at them.

ACCEPTANCE CRITERIA
1. Every key listed does what the list says, checked in a browser.
2. The list is hidden on an emulated phone and shown on a desktop.
3. No overflow at the three sizes, text contrast at least 4.5:1. All existing tests still pass.

VERIFICATION
`npx vitest run src/client/practice`, `npx eslint src/client/practice`, `npm run typecheck`, and the browser check. Delete the songs your test adds, and only those.

STOP CONDITIONS
Stop and report BLOCKED if the change needs a file outside your list.
