# Implementation Plan: Bilingual learning layers

## Overview

The first Mummy's Party comparison demo exists. Checkboxes below describe the remaining evidence or work; none is checked merely because the PRD describes it.

On 2026-11-29 the product owner accepted the four pilot timing records and a small recorded sound/spelling exercise for a provisional demo. This is permission to enable the demo, not Afrikaans speaker or educator approval. [Baton 76c9cbf0](https://baton.celladoresystems.com/tasks/76c9cbf0-5fb9-4c1d-a47e-b3eee07c78ff) tracks the later review.

The [task 0 contract review](contract-review.md) records the source inventory, four profile/language browser paths, clip-gating tests, current host coupling and the frozen technical v1 host record. Speaker/educator review remains open.

Task 7 adds second-language selection and an optional German entry. The German text is unreviewed demo material. Its review is a separate gate from the Afrikaans review in Baton 76c9cbf0.

Requirement references use the new acceptance-criterion numbers, with the legacy IDs in parentheses.

## Tasks

- [ ] 0. Review and freeze the first bilingual teaching and presentation contract.
  - [x] 0.1 Reproduce the current Zoe and Max first-piece paths in both languages; record exact scene/line/clip coverage, the two pilot timing lines, missing pairs and current host coupling.
    - Done: source and focused-test inventory: 28 paired manifest entries per locale, four generated timing entries, opening-video exclusion, available static files and current lookup boundary.
    - Done: browser reproduction: Zoe and Max in English and Afrikaans, including comparison and progression.
  - [ ] 0.2 Ask an Afrikaans speaker and educator to review selected phrase meanings, written text, pilot timing and age fit. Record decisions and owners for open PRD 08 questions; keep unreviewed material labelled as a demo.
  - [x] 0.3 Freeze the optional versioned pair/phrase/timing record and exact-match fallback, with the Engine transition and answer boundary explicit. Record whether the first reusable source is host data or Story YAML before changing either contract.
  - _Requirements: 1.1, 2.1, 3.5, 6.1, 7.4 (S8-1, S8-2, S8-3, S8-6, S8-7)_
- [x] 1. Verify and harden the existing comparison slice.
  - [x] 1.1 Test both child paths, pair gating, phrase connection, independent replays and audio cancellation without story progression.
  - [x] 1.2 Review desktop and narrow layouts, keyboard focus, mute and reduced motion; fix any dialogue, target or control overlap.
  - _Requirements: 1.1, 1.4, 1.6, 2.3, 6.4, 7.1 (S8-1, S8-2, S8-6, S8-7)_
- [x] 2. Make bilingual presentation data reusable across hosts.
  - [x] 2.1 Validate and document optional pair, phrase and timing records; adapt the demo fixture without requiring it in the player package.
  - [x] 2.2 Prove a second host can provide the same record and that missing or invalid data leaves ordinary playback intact.
  - _Requirements: 1.2, 2.1, 6.1, 6.2, 6.5 (S8-1, S8-2, S8-6)_
- [ ] 3. Extend verified readalong.
  - [ ] 3.1 Visually verify Zoe and Max pilot timestamps against their exact English and Afrikaans clips; reject stale or approximate timings.
    - Done: confirm the four static clips load and their metadata durations match the final recorded timestamps; product owner accepted these for the provisional demo. Audible word-boundary and educator review remains open in Baton 76c9cbf0.
  - [ ] 3.2 Map verified timestamps into remaining recorded clips and generic dialogue, with pause/resume/replay/line-change cleanup. Treat video separately when paired recordings and timing exist.
    - Done: render host-verified exact-clip spans during ordinary dialogue narration, clearing on stop, mute, replay or line change. Remaining clips have no verified timestamps yet.
    - Done: use the Step line's `wordTimings` for ordinary recorded dialogue, mapped to exact text offsets in order; a missing or out-of-order word, or backwards timing, rejects the whole line. Add a runtime clip-fit check that suppresses a highlight whose last word ends more than 100 ms after the playing clip's duration, or before half of it; when the duration is unknown the host's verified flag stands. The comparison replay uses the same check. Audible word-boundary review remains open.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10 (S8-3, S8-7)_
- [ ] 4. Add reviewed sound and spelling for a small Afrikaans set.
  - [ ] 4.1 Author and approve sound groups, separate sound and letter-name clips, blend order and whole-word replay with an Afrikaans-speaking educator.
    - Done: enable a provisional `binne` exercise on Zoe's first hazard line with recorded `bin` + `ne`, blend, whole-word and letter-name clips. Product owner accepted demo use; educator review remains open in Baton 76c9cbf0.
  - [ ] 4.2 Build optional Sound it out and Spell controls and verify unavailable-asset, age, keyboard and mute behavior.
    - Done: add the optional age-scoped host record, independent controls and clip-sequence cleanup; enable the provisional Mummy's Party `binne` vocabulary for the demo.
    - Done: show the status "This sound is not available right now." (Afrikaans: "Hierdie klank is nie nou beskikbaar nie.") when a clip fails to load or play, and reset the control. Show the tools wherever the Afrikaans line is shown: inside the comparison panel when Afrikaans is compared, and below the dialogue when Afrikaans is the story language and no second language is chosen. Hide them when German is the second language.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 6.4 (S8-4, S8-6, S8-7)_
- [ ] 5. Pilot optional sentence building for an older-child path.
  - [ ] 5.1 Author phrase cards, accepted order, explanation and replay; get age and language review.
  - [ ] 5.2 Verify skip/continue and that the exercise never affects a fire-safety answer or Engine transition.
  - _Requirements: 5.1, 5.2, 5.3 (S8-5, S8-6, S8-7)_
- [ ] 6. Publish acceptance evidence and the exact supported-layer matrix.
  - [ ] 6.1 Run focused validation, component and browser checks for both languages and child paths, including a second-host pass.
  - [ ] 6.2 Record implementation, educator and host acceptance separately; describe only verified layers as supported. Report German separately from Afrikaans, and do not describe German or the Afrikaans demo material as approved teaching content.
  - _Requirements: 7.1, 7.2, 7.3, 7.5, 7.6, 7.7 (S8-7)_
- [ ] 7. Second-language selection and German.
  - [x] 7.1 Add the Second language selector (Afrikaans UI: Tweede taal): default None, hidden on check screens, session persistence under `mp:second-language`, and host starting values through the `secondLanguage` prop, the `second-language` attribute and `?second=` in the demo shell. An explicit host value wins at start; with none, the session choice is restored.
  - [x] 7.2 Accept the optional `de: { text, clipUrl? }` entry in the version 1 record, with browser-voice playback (de-DE) and a no-voice fallback that disables replay and shows "No German voice on this device." when the device lists no German voice (re-checked on `voiceschanged`).
  - [x] 7.3 Add provisional German text for the 20 comparable first-piece lines in `content/manor/fire-door.de.second-language.json`, attached only while the stored English exactly matches the line.
  - [x] 7.4 Add tests (36 new tests across 7 files) and run a headless browser pass. That browser lists no German voice, so German replay was disabled with "No German voice on this device."; German speech has only unit-test coverage and has not been heard.
  - [ ] 7.5 Get a German speaker and educator to review the 20 German lines. This is a separate gate from the Afrikaans review, tracked in [Baton 3b55274d](https://baton.celladoresystems.com/tasks/3b55274d-2315-4c9f-bfe3-f74b81bc8550) together with 7.6.
  - [ ] 7.6 Check German playback by ear on a device with a German voice.
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10 (S8-8, S8-9)_

## Notes

- Nothing is checked because the PRD describes it; checked items have implementation and test evidence only.
- Afrikaans and German material in the demo is provisional demo material, not approved teaching content.
- The intermittent Player test race was fixed: React effects are now settled after every async Testing Library query, in `src/test-setup.ts`. 5 of 24 contended runs failed before the fix and 0 of 48 after.
- Audible word-boundary review for timing and audible German playback are both still open.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["0.2"] },
    { "id": 1, "tasks": ["3.1"] },
    { "id": 2, "tasks": ["3.2"] },
    { "id": 3, "tasks": ["4.1"] },
    { "id": 4, "tasks": ["4.2"] },
    { "id": 5, "tasks": ["5.1"] },
    { "id": 6, "tasks": ["5.2"] },
    { "id": 7, "tasks": ["6.1"] },
    { "id": 8, "tasks": ["6.2"] },
    { "id": 9, "tasks": ["7.5", "7.6"] }
  ]
}
```
