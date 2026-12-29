# Bass app

## Codebase index
This project has a map at `.claude/codebase-index/INDEX.md`. Read it before exploring the code, and open individual files only when the task needs their contents. Update it in the same commit as any change to the files it describes.

## Git
Work on `main`. Commit and push automatically after each verified change.

## Storage must stay free
The user wants Cloudflare R2 to cost $0, whoever uses it. Free each month: 10 GB, 1 million class A operations (write, list), 10 million class B (read). Rules:
- The app counts every operation before making it and stops at 9 GB, and at 800,000 A and 8 million B in any 31 days (`LIMITS` in `src/server/routes/sounds.ts`). Never raise these, and never add an R2 call that skips `spend()`.
- Test only against local storage. Never loop over, bulk-copy or load-test the live bucket. Standard storage only: Infrequent Access has no free allowance. No other buckets, event queues or paid add-ons without asking.
- Before any work on the live bucket, check the last 31 days' real use (query in the map, "Storage use") and tell the user if any figure is over 80% of the free allowance.

## Current state
Everything in the approved plan is built and tested. Every push to `main` deploys the live site. Real YouTube songs work on the user's PC and phone. Each song's sound is saved in R2 the first time it is opened, then plays without the home computer. Still to be judged by ear: bass note accuracy, slowed-down sound and loops. Open risks and ideas: `final.md` and `improvements.md` in the run folder named in the map.
