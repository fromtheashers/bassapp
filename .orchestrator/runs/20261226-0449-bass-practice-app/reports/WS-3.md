STATUS: DONE

DELIVERABLES
- /home/user/bassapp/src/lib/bass/index.ts: the public interface, exactly as fixed in the brief
- /home/user/bassapp/src/lib/bass/positions.ts: `openStrings`, `positionsFor`, `placeNotes`. The whole line is fingered together, with hand position, time to move, and consistency for notes that come back.
- /home/user/bassapp/src/lib/bass/bars.ts: `songBars`, plus an internal `barTimeline` that also says which bars have a known time. Stray timings are dropped.
- /home/user/bassapp/src/lib/bass/fills.ts: `suggestFills`, with 5 easy, 6 medium and 6 advanced shapes
- /home/user/bassapp/src/lib/bass/{positions,bars,fills}.test.ts: 33 tests

ACCEPTANCE CRITERIA
1. Every in-range note gets a playable position, others are flagged and not dropped: MET. Evidence: positions.test.ts "places every note a 4/5-string bass has, and flags the rest" (MIDI 5 to 84, both basses).
2. No jump over 5 frets when a closer position exists, on the fixture lines: MET. Evidence: "makes no needless jump in the rock/walking/disco line"; open strings count as fret 0. Outside the fixtures it is not absolute. In 300 random, deliberately jumpy lines, 62 of 9,300 moves broke it, 25 of them between two fretted notes. Those are mostly 12 → 5 or 6 on the G string, when coming back down the neck.
3. Allowed notes only, exact fit in the last one or two beats, leads to the next chord: MET. Evidence: the property test in fills.test.ts covers 720 generated songs at 3 levels. They span 12 keys, major and minor, 4/4, 3/4 and 6/8, drifting timings, 4 and 5 strings, with and without a bass line, and 7th, sus, dim, aug and slash chords. Every section change got a fill, and every fill passed.
   - Every fill aims at the next chord's root, or its written slash bass note. It ends one or two frets from it, on its octave, or on its fifth.
4. Same song and level give the same fills, covered by tests: MET. Evidence: "gives the same fills for the same song and level" and "doesn't repeat one lick through a song".
5. Fill notes playable, no overlaps, 5,000 notes under 100 ms: MET. Evidence: the property test checks playability, pitch and end-to-start timing. The speed test asserts under 100 ms.

MEASUREMENTS
- Placing 5,000 notes (no baseline given): 17 to 38 ms on 4 strings, 23 to 26 ms on 5. Command: a throwaway script outside the repo, bundled with `rolldown` and run with `node`.

VERIFICATION RUN
- `npx vitest run src/lib/bass`: 3 files passed, 33 tests passed
- `npx eslint src/lib/bass`: no problems, exit 0
- `npm run typecheck`: exit 0

Fixture lines, 8 notes per block (walking line: 4 per block):
```
Rock, root and fifth: G C D G
G|------------------------|-------0-----------0----|-------2-----------2----|------------------------|
D|-------0-----------0----|------------------------|-0--0-----0--0--0-----0-|-------0--------0-------|
A|------------------------|-3--3-----3--3--3-----3-|------------------------|-------------------2----|
E|-3--3-----3--3--3-----3-|------------------------|------------------------|-3--3-----3--3--------3-|

Walking
G|------------|-------2--1-|-0----------|-------0----|----2--5--1-|----1--4--3-|-2--0-------|------------|
D|-------2--3-|-0--3-------|----3--0----|----2-----4-|-3----------|-2----------|-------3--2-|------------|
A|-0--3-------|------------|----------2-|-3----------|------------|------------|------------|-0--2--3--4-|
E|------------|------------|------------|------------|------------|------------|------------|------------|

Octave disco: A D G C
G|----2-----2-----2-----2-|----7-----7-----7-----7-|------------------------|----5-----5-----5-----4-|
D|------------------------|------------------------|----5-----5-----5-----5-|------------------------|
A|-0-----0-----0-----0----|-5-----5-----5-----5----|------------------------|-3-----3-----3-----2----|
E|------------------------|------------------------|-3-----3-----3-----3----|------------------------|
```
One fill per level (key of C, 4/4, 100 bpm, last two beats of the bar):
```
EASY, F to C, "Walk up to C": F G A B, four eighths
"Each note is the next one up, so your ear hears F climbing until it arrives on C."
A|-------0--2-|
E|-1--3-------|

MEDIUM, G to C, "Creep down to C": G B D Db, four eighths
"It closes in on C from above in tiny steps, and Db, one fret above C, pulls you into it."
D|-------0----|
A|----2-----4-|
E|-3----------|

ADVANCED, C to Am, "Up and over to A": C D E F E D C B, eight sixteenths
"It rises from C and curls back, filling the gaps between the chord's notes, and then B, two frets above A, pulls you into it."
D|----0--2--3--2--0-------|
A|-3-----------------3--2-|
```

FILES CHANGED
- /home/user/bassapp/src/lib/bass/index.ts
- /home/user/bassapp/src/lib/bass/positions.ts
- /home/user/bassapp/src/lib/bass/bars.ts
- /home/user/bassapp/src/lib/bass/fills.ts
- /home/user/bassapp/src/lib/bass/positions.test.ts
- /home/user/bassapp/src/lib/bass/bars.test.ts
- /home/user/bassapp/src/lib/bass/fills.test.ts

ASSUMPTIONS
- **6/8 beats:** a "beat" is a chart beat, so in 6/8 a fill fills the last two eighth notes: 2 notes at easy and medium, 4 at advanced. It is short, but matches "last one or two beats" and `SongBar.beats`.
- **6/8 tempo:** `bpm` counts two pulses a bar, because `analyze.ts` stores it that way. If the known timings fit six counts a bar better, that reading is used.
- **"Untimed" last bar:** this means none of its own chord changes has a usable time. A bar that only holds a chord counts as timed if the bar before it is.
- **Skipped spots:** a fill is also skipped when the next section opens with N.C. So a song whose only section change is untimed, or has silence on either side, gets no fill.
- **Fast songs:** when a sixteenth would last under 0.08 s (above about 187 bpm in 4/4), advanced fills use eighths.
- **Chord spelling:** chord symbols in `SongBar` are spelled for the song's key by `buildView`, like the chart. A Bb typed in the key of C shows as A#.
- **Landing note:** fills aim for the octave the song's bass line plays on the next chord. Without one, they use the lowest such note from the E string up.

OPEN ISSUES / QUESTION FOR ORCHESTRATOR
- **Changing between 4 and 5 strings:** string numbers count from the lowest string, so a user-placed "string 0" means E on a 4-string and B on a 5-string. `placeNotes` keeps user positions as the brief says, so after a switch they would show the wrong pitch. Whatever changes `song.strings` should move saved `string` values up or down by one, or clear those that no longer fit.
- **Practice screen:** fill notes run end to start with no gaps, and they replace the song's own notes between `fill.start` and `fill.end`. The screen needs to hide or mute those notes.
- **Codebase map:** `src/lib/bass/` is still marked "(planned)" in INDEX.md. I left that for you.
