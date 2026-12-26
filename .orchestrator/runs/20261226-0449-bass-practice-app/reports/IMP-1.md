# IMP-1 report (condensed from the worker's hand-back)
Status: DONE. Files: `src/lib/analysis/chordModel.ts`, `src/client/import/flow.ts`, `flow.test.ts`.
`warmChordModel()` starts the download when an import starts. If it fails, the draft tries once more, then uses the built-in chord finder.
Measured 11.9 s before, 1.2 s after, same command. 28 tests, lint and types pass. The retry inside the draft has no test of its own.
