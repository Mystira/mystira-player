# Implementation Plan: Staged scenes runtime contract
## Overview
A future plan for the Player side of staged scenes, in order: validate every Step at the Player boundary, name today's Capabilities, add shots, then run acceptance. Every task below is unchecked. No task starts until Jurie approves this spec, and the tasks marked blocked also wait for the named decision in `design.md`. Tests are written as a separate step after each implementation task, and a test plan is shown for approval before test files are written (workspace testing rule). Story import, Admin compilation, media custody, Release pinning and the Host projection are not tasks here; they belong to their owners under Baton `e84702e5`.

## Tasks
- [ ] 1. Validate Steps at the Player boundary
  - [ ] 1.1 Validate every Step from every `Engine` before rendering it
    - Run the node validator on the result of `startSession`, `resumeSession` and `respond`, including a Host-supplied engine (design P5)
    - A failing Step shows the Unsupported_State or the error view, is not rendered, and submits nothing
    - A `notFound` from `respond` replaces the scene with the error view instead of keeping it under an alert (design P12)
    - A failed picture turns its hotspots into the visible choice list instead of keeping tap targets over the fallback (design P13)
    - _Requirements: 1.4, 1.5, 8.6, 11.3_
  - [ ] 1.2 Tighten regions and media URLs
    - Reject a `rect` region outside the picture or of zero size, and a `circle` with zero radius or outside the picture
    - Reject `data:` and `blob:` media URLs and anything that is not `https:` or page-relative (Open decision S5 may change the allowed set)
    - Check existing content and fixtures first and list any that the tighter rules would reject before changing them
    - _Requirements: 8.5, 10.2_
  - [ ]* 1.3 Write property tests for the validator
    - **Property 1: The node schema has no place for private data** (a Player-side check; that a Host never sends private fields is tested at the Host projection by its owner, not here)
    - **Property 5: Hotspots lie inside the picture**
    - **Validates: Requirements 1.3, 2.2, 8.5, 10.2**
- [ ] 2. Name the Capabilities
  - [ ] 2.1 Expose the supported Capability list and honour `requires`
    - S4 is partly decided: the read-only list (`capabilities` on the element and its class, and the `mp-ready` detail) is done with the `stage.shots@1` capability PR. The unsupported notification with scene ID and missing names (requirement 3.2) is still open, so this task stays unticked
    - `stage.picture@1`, `stage.layers@1`, `stage.cast@1`, `stage.hotspots@1`, `audio.clips@1`; `stage.shots@1` only after task 3
    - **Gates before `stage.shots@1` is added to `PLAYER_CAPABILITIES`** (recorded 2026-12-04). **Both met**, and `stage.shots@1` is reported by the capability PR that followed them (exact head reviewed by Jurie before merge):
      - **F3, media URLs: met.** Player #86, merged as `2d4640f` on top of staged shots (#87, `1b616c1`), applies the shared `MediaUrlSchema` (posters included) to `media.shots[].imageUrl`, shot `layers`, `characters` and overlay narration, with an integration test in `src/schema/media-url.test.ts`.
      - **F4, browser and axe: met.** Player #88, merged as `7bc664b`: `tests/e2e/staged-shots.spec.ts`, Playwright with axe through the custom element, passed at its exact head in CI, including the rejected-media-URL case.
    - An unknown or unsupported required Capability shows the Unsupported_State and notifies the Host with the scene ID and missing names
    - _Requirements: 2.3, 2.4, 3.1, 3.2, 3.3, 3.6_
  - [ ]* 2.2 Write tests for negotiation
    - **Property 2: Unknown required capability never advances**
    - **Validates: Requirements 3.2, 3.6**
- [ ] 3. Shots
  - [x] 3.1 Add `media.shots` to the node schema and render it
    - Open decision S1 is decided (#83): without `stage.clock@1`, shots change only on the line-bound `fromLine` or the explicit Next shot control, never on a timer
    - Cut replaces picture, layers and cast at once; shot fields fall back to the node, never to the previous shot; reduced motion makes cuts instant
    - The interaction belongs to the last shot; Back and resume start at the first shot
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 6.1, 6.4_
  - [ ]* 3.2 Write component and property tests for shots
    - Open: the generated (fast-check) property tests are not written. Example tests in `src/player/Player.shots.test.tsx`, `src/player/shots.test.ts` and `src/schema/node.test.ts` already cover each property for fixed cases (Property 6 in "shots: tap targets")
    - **Property 3: Shot fields fall back to the node, never to the previous shot**
    - **Property 4: Answers only on the last shot**
    - **Property 6: Tap targets sit only over their own picture**
    - **Validates: Requirements 4.2, 4.5, 4.6, 6.4, 8.6**
- [ ] 3a. Feedback, assessment and score presentation
  - [x] 3a.1 Add `speakerId` to task, check question, hotspot reveal and feedback lines; add reveal `audioUrl`; add `node.feedback`
    - Done in Player #73 (`d8bbf5b`): `checkStep`, `feedback.lines@1` and `speakers.bound@1`. Fixture speakers synced with Host #5667 `e6d6078a4` (Ghost)
    - Speaker box, in-order speech through the arbiter, Replay of the whole sequence; no local selection of lines
    - Play `question.audioUrl` for checks
    - _Requirements: 13.2, 13.3, 13.4, 13.6_
  - [ ] 3a.2 Give `LocalEngine` the same presentation from the agreed Story fields
    - Unblocked: S8 locked 2026-12-02 (13.13). Keeps the demo and Host paths equal
    - Done (S8 slice): `lines: []` compiles to no line and never plays a `media.audio` clip; absent `lines` gives no line by default, and only the local demo loader keeps its Narrator line from `description`, labelled unresolved demo behaviour (`speechIntent.ts`); `check-content.py --publication` rejects absent `lines` and `lines: []` beside a recorded clip, and the default check says publication is not checked
    - Still open: second-wrong teaching scene, one selected result line, and the approved question field (blocked on Story's short-question field and approved q1 to q3 copy; check questions stay the scene description, a demo-only limitation). Fire Door demo scenes keep their narration until their individual content rulings arrive
    - Second-wrong teaching scene, approved question field, one selected result line, `lines: []` silent
    - _Requirements: 13.5, 13.6, 13.7, 13.8_
  - [ ]* 3a.3 Write tests for feedback, assessment and score
    - The #5667 fixture Steps as Player fixtures; a Step scan for private keys; speaker mismatch rejected; second wrong never advances without Next; `lines: []` silent
    - Partly done in #73 (the fixture Steps, speaker mismatch, unsupported capability); the rest waits for 3a.2
    - **Validates: Requirements 13.1 to 13.9, 13.13**
- [ ] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.
- [ ] 5. Acceptance
  - [x] 5.1 Add a synthetic staged-scene fixture and the Playwright checks
    - Done in Player #88 (`7bc664b`), every case below with axe; the capability PR then ran it against the shipped bundle and kept one case for an older Player that does not report `stage.shots@1`
    - One shot, several shots with hotspots on the last, a failed layer, a failed last-shot picture (choice list), an unknown required Capability, a malformed Step, more than three characters, a region outside the picture, a rejected media URL; axe on each
    - Invented names and generated images only; no copied Player art
    - Show a test plan for approval before writing any test file
    - _Requirements: 12.1, 12.2_
  - [ ] 5.2 Record what this does not prove
    - Published-to-Player playback needs a signed-in Host session on a Release and a real-device observation; record that gate as open in the PR, not as done
    - _Requirements: 12.3_

## Notes
- Tasks marked with `*` are optional in the Kiro sense, but the workspace testing rule applies to every test task.
- Not Player tasks: motion (`stage.motion@1`, Open decision S2), cue timing and effects (`audio.cues@1`, S3), and a live 3D renderer (`stage.3d@1`, Spec 5 requirement 5).
- `media.video_audio` and `stop_sound_effects` stay proposals under the Player audio spec. Nothing here waits for them.
- The Player schema mirror (`schema/story-schema-2.1.json`) is not changed by any task here.
- Size: every task keeps the element build under 140 kB gzipped.

## Task Dependency Graph
```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1", "3a.1", "3a.2"] },
    { "id": 3, "tasks": ["3.2", "3a.3"] },
    { "id": 4, "tasks": ["4"] },
    { "id": 5, "tasks": ["5.1"] },
    { "id": 6, "tasks": ["5.2"] }
  ]
}
```
