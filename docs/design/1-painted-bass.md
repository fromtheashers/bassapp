---
name: Bassline
description: A painted bass, played on screen. Flat section colour, a black neck, strings at their real relative thickness.
colors:
  ink: "#101212"
  neck: "#151616"
  neck-2: "#232525"
  on-neck: "#f1f3f3"
  on-neck-2: "#b1b5b5"
  steel: "#c6c9c9"
  fret: "#494c4c"
  paint-verse: "#93c7ab"
  paint-chorus: "#f4606c"
  paint-prechorus: "#efcf62"
  paint-bridge: "#8db9dc"
  paint-plain: "#d6dbdb"
typography:
  family: "Archivo Variable (weight and width axes), @fontsource-variable/archivo, SIL OFL 1.1"
rounded: { small: "5px", control: "8px" }
---

Working reference: `docs/design/1-painted-bass.html` (open it in a browser, press play).
Design 1 of 6. The user is choosing; the chosen one becomes the root `DESIGN.md`. Set 2026-12-26. It would replace
the first "stained glass" look carried over from guitar-app.

## Idea

The screen is the instrument: a flat painted body, a black neck across it, black controls like a pickguard.
The paint is the current song section, so a player knows where they are from the corner of an eye.
The one question every practice view answers first: **what do I play next?**

## Colour

- One paint fills the ground at a time: verse green, chorus red, pre-chorus yellow, bridge blue, everything else grey.
  A section keeps its colour everywhere it appears (song map, chart, library).
- Text on paint is always `ink`, at full strength. No grey text on paint. Quieter means smaller or lighter weight.
- On the neck and controls, the paint marks only what is live: the note now (filled), the note next (ring), Play.
- Selected controls are `on-neck` with ink text. Nothing else on the controls is coloured.
- **Low light** (`data-light="low"`): ground becomes `ink`, the paint moves to the notes, chips and current section.
  A user setting, remembered. Every screen must work in both.
- Screens with no song playing (library, add, edit, sign in) use the plain grey paint as the ground, black for the
  main panel or action, and section paints only where they show real sections.

## Type

Archivo only. Expanded widths (112-118%) and 750-800 weight for note names and chords; normal width for the rest.
Practice view is read from about a metre: the note now is 88-196px, next note and chords 22-88px, and nothing
needed while playing is under 17px. Other screens: titles 24-32px, body 16px, nothing under 14px.
Tabular figures wherever numbers change. Sentence case. No small labels above headings, no monospace.

## Shape and depth

Flat. No shadows, gradients, glows, glass or textures; this is paint, not a picture of a guitar.
2px ink outlines on paint, one tone step on black. Corners 5-8px; the only circles are notes and Play.

## Signature parts

- **Strings at gauge.** Four strings drawn 9, 7, 5 and 3px thick (a fifth, low B, at 11px), repeated in the tab lines
  and the logo. G is on top in both the neck and the tab, as in written tab.
- **Song map.** The whole song as section blocks in proportion to length, with a playhead. It is also the seek bar.
- **Chord line.** The current four bars of the chart, current bar filled. The full chart opens from it.
- **Tab.** Note blocks as long as the note lasts, sliding under a fixed playhead. Suggested fills are outlined,
  never filled, so a suggestion is never mistaken for what is on the record. Low-confidence notes must also look
  different from both, with a label.

## Motion

- The neck, tab and playhead follow the audio clock, linearly. They are never eased or delayed.
- One authored moment: when playback crosses into a new section, the new paint sweeps left to right in 420ms,
  `cubic-bezier(.77,0,.175,1)`. It does not run on seeking.
- The played string thickens and settles in 260ms.
- Presses scale to 0.96 in 140ms with `cubic-bezier(.23,1,.32,1)`. Menus and sheets under 250ms, from their trigger.
- Keyboard actions never animate. Hover effects only on devices with a real pointer.
- Reduced motion: no sweep, no string movement; colours change at once. The tab still moves, because it is the content.
- Animate only transform, opacity and clip-path.

## Layout

- Practice view fits one screen without scrolling at 1440x900, 1280x720, 820x1180, 390x844 and 360x640.
- Controls stay at the bottom, targets at least 44px, Play the largest. Space plays and pauses, L loops.
- On a phone the neck shows about seven frets and moves to keep the current and next notes in view.
- The neck and tab run edge to edge; everything else keeps the page margin.

## Known gaps in the mock

It is silent, has a made-up song, does not move the neck above fret 7 on a phone, needs about 785px of height on a
laptop and 720px on a small phone, and leaves loose space on a tablet. The real screen must close all of these.

## Where the ideas come from

- Emil Kowalski's design engineering rules (motion, press states, restraint).
- Impeccable (task screens put recognition first; pick light or dark from where the screen is used).
- Taste skill v2 and its notes on Awwwards winners: Paul Kalkbrenner (each chapter one flat colour, poster-size
  grotesque type) and Maria Vasilyeva (a whole body of work as one track with a playhead).
