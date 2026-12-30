# Design: the road and the pedals

Chosen by the user on 2026-12-26. Working reference: `docs/design/7-night-drive-with-pedals.html` (open it in a browser and
press play). Where this file and the mock differ, this file wins.

**The idea:** an amp with a dark screen. The notes drive towards you down the neck and land on the fret you play. The
controls are pedals under the screen, big enough to hit with a bass in your hands.

## Rules that must hold
1. **Colour means a string, and nothing else.** No coloured buttons, badges, links or section names.
2. **Controls show their state by light.** On is a light pedal with a red lamp; off is a dark pedal with the lamp out.
   The state is also written as a word (`On`, `Off`, `Verse`), so it never depends on colour.
3. **Notes are labelled where they fall:** string and fret (`A3`) on the road, note name (`C`) on the neck.
4. **The screen gets the height.** Pedals stay one slim row, or two on a phone.
5. Three things are readable from a music stand two metres away: the current note, the next fret, the current chord.

## Colours
| Token | Value | Use |
|---|---|---|
| `--case` | `#33383b` | page background, the amp's case |
| `--screen` | `#0c0d0e` | screens: panels that hold content |
| `--road` / `--neck` | `#141617` / `#1d2021` | road surface / fretboard |
| `--slot` | `#272b2d` | inactive section, input or row on a screen |
| `--ink` | `#f4f6f6` | main text |
| `--ink-2` | `#a7adb0` | quieter text; not on a pedal |
| `--pedal` / `--pedal-on` | `#596266` / `#dde3e4` | pedal off / on (text `--ink` / `--screen`) |
| `--pedal-edge` | `#1f2426` | the solid edge under a pedal |
| `--key` | `#c2cbcd` | a choice inside a lit pedal; the chosen one is `--screen` with white text |
| `--ring` | `#8b9599` | ring round a foot switch |
| `--lamp` | `#e5232f` | the lamp when on, and nothing else |
| strings, low to high | B `#b79cff` (5-string only), E `#ff6b6b`, A `#ffd447`, D `#58b8ff`, G `#6be39a` | strings and notes |
| suggested fill notes | darker string colour with a 4px outline in the full colour, white label | fills on the road |
| a note the app is unsure of | same colour, dashed outline and `?` after its label | low confidence |

Errors are plain text with a warning icon, not red blocks. One theme: it is already dark, for low-lit rooms.

## Type
Chakra Petch only (`@fontsource/chakra-petch`), weights 600 and 700, tabular figures. Sizes: 14 (smallest), 17 (body), 20
(pedal names, headings in a list), 28 (page titles, speed), and the current note at 84 to 140. Sentence case everywhere: no
all-capitals labels, no letter-spacing.

## Shape
Screens 12px corners; pedals 10px; keys 7px; section blocks and inputs 4px. A pedal has a solid 7px edge below it (5px on a
phone). No blur, glow, gradient, glass or soft shadow anywhere.

## Practice screen
- **Screen, top row:** back link, song title, then the song map: one block per section, as wide as the section is long.
- **Screen, road:** about 8 beats ahead, seen from high up. A bar line per bar with its chord at the right-hand end. "Try a
  fill" beside the chord where a fill is suggested. Notes stand on their own fret; an open string is a line across the road.
- **Corners of the road:** current note, its string and fret, and the next one (left); section, bar and four chords (right).
- **Neck:** strings and frets to 12 (7 on a phone), moving up when a note is higher. White disc for now, outlined disc for next.
- **Play waits for the sound:** while a song loads, the Play pedal says "Loading" with a percentage and does nothing. If loading fails, the song can be played silently.
- **Pedals:** Bass (With bass, No bass, Bass only), Speed, Loop, Fills, Play. On a phone: Bass and Play, then Speed, Loop, Fills.
- **Chord chart:** the full chart opens over the road and is one press away, because the road only shows two bars.
- **Keys:** Space plays, 1 changes the bass, 2 slower, 3 faster, 4 loop, 5 fills, left and right arrows move a bar. A foot
  pedal that sends key presses can use these.

## Other pages
Same parts: content sits on a black screen, actions are pedals or keys. The song list is rows on a screen: title large, artist
and key beside it. Preparing a song shows its real steps and progress on the screen. No cards within cards, no icon tiles, no
marketing text.

**Storage** (under the song list) is drawn as bars, in white and grey because of rule 1: one bar split by kind of file, then a
bar each for space, writes and reads against the app's limits. Every bar has its name and number beside it, so nothing depends
on telling the greys apart, and any use above zero shows at least a sliver.

## Motion
- The road moves because the music does. Nothing else moves on its own, except the pulse bars and the connected steps.
- **Pulse bars** (`shared/PulseBars.tsx`) are for every long wait: a row of level bars, the finished ones lit, with a pulse running
  along them so a slow step never looks stuck. The step's name and the real percentage stand beside them. With reduced motion
  they are a still meter. Short waits stay as plain words.
- **Connected steps** (Add song): numbered steps on one line. When a step is done it gets a tick and the line fills to the next step
  (220ms), which lights up only as the line arrives. Rows keep their height, so nothing jumps. White and grey only.
- Pressing: `transform: scale(.96)`, 140ms, `cubic-bezier(.23,1,.32,1)`. A panel opening: opacity and transform, 200ms.
- **Speed**: a tap on − or + pushes the number down or up (180ms). Up is faster. The number keys change it at once.
- Nothing animates on a key press. With reduced motion, the road jumps one beat at a time instead of gliding.

## Checks
Screens at 390x844, 360x640, 820x1180, 1280x720 and 1440x900: no sideways scroll, no cut-off control. Touch targets at least
44px. Text contrast at least 4.5:1. Focus outline 3px `--ink` with a 3px gap, or `--screen` on a lit pedal.
