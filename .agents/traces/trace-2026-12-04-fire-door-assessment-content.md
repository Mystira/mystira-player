# Fire Door assessment Player content slice

## What was found

- Kiro #91 was `15249c43ae589dda44a37dee7892a5f21e675c8a`. His `jpg-plates` worktree was dirty at `031e9efd99a04e08877586660eb0d5666f73bab5`; this work uses a separate Player worktree branched from `origin/dev` `a5eb8203f190bb4a3be51b20853a0ea60e905814`.
- The Player 2.1 YAML schema has `lines[]`, `task.text` and generic `practice.outcomes`, but no `assessment.question`, `assessment.second_try_wrong`, typed task/reveal speaker, result feedback buckets, or sound cue carrier. `LocalEngine` derives check questions from `scene.description` and advances a second wrong answer without the approved teaching state. It counts first-try correct answers but does not select a Ghost result line.
- Story v2 private draft SHA-256 `CF51493ED81D7230CEE4E2019C712920D0FA1EDC582F45EE9E59FE5779A738E8` supplies the exact missing text and speakers. `docs/reviews/fire-door-assessment-content-handoff-2026-12-04.md` maps every assessment scene to current Player fields and the next acceptance case.
- Safe YAML edits: explicit `lines: []` in three research tasks; exact `q2_verify` and `q3_verify` lines; exact `q3_find` task/floor reveal and `q3_verify` smoke reply. No poster row 4–6 outcome, P4 voice placement, or unsupported speaker field was added.

## Why it matters

- Assigning Ghost questions to `description` or Firefighter feedback to speakerless outcomes would make a playable-looking demo with wrong speech semantics. The content handoff leaves those source fields unchanged until Kiro adds the typed rendering/engine route.
- The alarm and phone ring require a separate exact-file trigger manifest and distribution gate. Do not copy either private MP3 to Player public assets based on source-use approval alone.

## What to watch for

- Kiro can merge this content PR independently of #91 staging; later integration must preserve its exact YAML lines and tests. Do not overwrite #91's dirty worktree.
- Verify question/speaker separation, second-wrong teaching/Next, keyed `q2_find` Firefighter replies, one score-bucket result line, and exactly one approved alarm cue before treating the assessment as accepted.
- Verification: Player Zod schema suite and focused assessment tests 51/51; TypeScript `tsc --noEmit` passed. Python `check-content.py` could not start because this environment lacks `jsonschema`, and the available `.venv` points at a removed Python executable. No deployment or audible review performed.
