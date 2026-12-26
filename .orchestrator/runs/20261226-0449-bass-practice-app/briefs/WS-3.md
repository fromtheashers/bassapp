RUN: 20261226-0449-bass-practice-app
WORKSTREAM: WS-3: Bass engine

OBJECTIVE
The app teaches songs on bass guitar. This library decides where on the neck each detected note is played and writes short suggested fills, so the practice screen (built next) can show and play them.

TASK
Build a pure TypeScript library in /home/user/bassapp/src/lib/bass/ with tests: note positions, a bar grid, and fills.

CONTEXT
- React + TypeScript app in one repo; import alias `@/` = `src/`. Tests are vitest, next to the code. No new packages.
- Another worker is changing `src/client/`, `src/server/`, `src/lib/audio-source/` and `docs/` at the same time. Don't touch those; if a repo-wide check fails only in their files, say so and move on.
- Tuning: 4 strings E1 A1 D2 G2 = MIDI 28 33 38 43. 5 strings add B0 = 23 below. String 0 is always the LOWEST string. Frets 0 to 20.
- A `Song` has a text `chart`, a flat list `timings` (seconds for each chord change, by event index, some null), `bpm`, `beatsPerBar`, `duration`, `bassNotes`, `strings`. `buildView` in `src/lib/songView.ts` turns it into sections, bars and timed events. Real timings drift: bars are not all the same length.
- A note the user has already placed (`string` and `fret` set) must keep that position, and the notes around it should adapt.

INTERFACE (fixed: the practice screen is built against it). Export from `src/lib/bass/index.ts`:
```ts
export interface PlacedNote extends BassNote { string: number; fret: number; playable: boolean } // playable false = outside this bass's range
export function openStrings(strings: 4 | 5): number[];                 // MIDI, lowest first
export function placeNotes(notes: BassNote[], strings: 4 | 5): PlacedNote[];   // same order and ids; never drops a note
export function positionsFor(midi: number, strings: 4 | 5): { string: number; fret: number }[]; // for the note editor

export interface SongBar { index: number; section: number; sectionLabel: string; barInSection: number; barsInSection: number;
  start: number; end: number; beats: number[]; chords: { symbol: string | null; start: number; end: number }[] }
export function songBars(song: SongLike & { bpm: number; duration: number }): SongBar[]; // [] when nothing is timed

export type FillLevel = "easy" | "medium" | "advanced";
export interface Fill { id: string; level: FillLevel; bar: number; start: number; end: number; name: string; why: string; notes: PlacedNote[] }
export function suggestFills(song: Song, level: FillLevel): Fill[];
```
Unplayable notes get the nearest sensible position (for example an octave up) and `playable: false`, so the screen can still show them.

Musical requirements
- Positions: choose the whole line's fingering together (for example dynamic programming over candidate positions), minimising hand movement over time: a big jump is cheaper when there is a long gap. Prefer frets 0 to 7, a four-fret hand span, and staying on the same fret for repeated notes. It should look like what a teacher would write.
- `songBars`: use known chord times, fill gaps by interpolating between known times, and extend past the ends with the tempo. Bars never overlap or run backwards, even with a bad timing.
- Fills go at the end of a section that leads into another section, in its last one or two beats. If the last bar is untimed or silent (no chord), skip that spot. Every song with at least two timed sections and chords gets at least one fill at each level.
  - easy: quarter and eighth notes, root, fifth and octave, or a simple walk. medium: eighth notes, pentatonic, chromatic approach. advanced: sixteenths, chord tones with passing notes, more range. Several shapes per level, picked by a stable seed (song id, bar, level), so a song doesn't repeat one lick everywhere.
  - `name` is a few plain words ("Walk up to C"); `why` is one plain sentence a learner understands. No jargon left unexplained.
  - Handle 3/4 and 6/8, minor, 7th, sus, dim and slash chords (a slash chord's written bass note counts as its root for the target).

INPUTS
- /home/user/bassapp/.claude/codebase-index/INDEX.md (read first)
- /home/user/bassapp/src/lib/{types,songView,sections}.ts
- /home/user/bassapp/src/lib/music/{chords,chart,instruments}.ts and music.test.ts (test style)

SCOPE
Writable: `/home/user/bassapp/src/lib/bass/`
Read-only: everything else
Permitted special actions: none. No commit, push or install.

OUTPUT
`index.ts` plus as few files as is clear (for example `positions.ts`, `bars.ts`, `fills.ts`) and their tests. You have about 60 turns; this should need far fewer.

ACCEPTANCE CRITERIA
1. Every note from E1 (B0 on 5-string) up to fret 20 gets a playable position; out-of-range notes are flagged, not dropped.
2. On the fixture lines, no jump over 5 frets happens when a closer position exists.
3. Fills use only chord tones, scale tones or a half-step approach into the next chord, fit exactly in the last one or two beats of the bar, and lead to the next chord's root, third or fifth.
4. The same song and level always give the same fills. All of this is covered by tests.
5. All fill notes are playable on the song's bass, and two notes never overlap. 5,000 notes are placed in under 100 ms.

VERIFICATION
- `npx vitest run src/lib/bass`, `npx eslint src/lib/bass`, `npm run typecheck`: all pass.
- Test criterion 3 as a property over many generated songs (all 12 keys, major and minor, 4/4, 3/4, 6/8, uneven timings), not only a few examples.
- Print the tab for three fixture lines (a root-fifth rock line, a walking line, an octave disco line) and one fill per level, and include them in your report so the reviewer can judge them as a bass player would.

STOP CONDITIONS
Stop and report BLOCKED if the interface above can't be met with the data in `Song`.
