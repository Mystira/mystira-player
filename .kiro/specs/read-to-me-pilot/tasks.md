# Implementation Plan: Read to Me pilot

## Overview

Player-side work for the Read to Me pilot, in order: compile and validate timing, drive the highlight from the audio clock, add seek, add a controller with pause, resume and interruption handling, gate auto-advance on recorded clips, expose the host API, then run the acceptance tests. Tests are written as a separate step after each implementation task, and a test plan is shown for approval before test files are written (workspace testing rule). Host integration and signed-in acceptance are not tasks here; see Notes.

## Tasks

- [x] 1. Compile and validate scene timing
  - [x] 1.1 Add the timing compile function
    - Add `compileSceneTiming` in `src/engine/local/` with the rules in the design (source preference, conflict, no authored lines, placeholder check, validation through `wordsFromLineTimings`)
    - Call it from `compileScene` for the single narrator line that plays `media.audio`
    - Do not change `schema/story-schema-2.1.json` or add a Story YAML field
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.4_

  - [x]* 1.2 Write unit and property tests for timing compilation
    - **Property 1: Compiled timing matches displayed text or is absent**
    - **Property 2: Source preference and conflict**
    - **Property 3: Authored lines receive no scene timing**
    - Add a property-testing library as a dev dependency for these tests (needs approval, as `package.json` is protected)
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7**

- [x] 2. Drive the highlight from the audio clock
  - [x] 2.1 Read `currentTime` on animation frames
    - Update the clock in `Player.tsx` or the new controller from `requestAnimationFrame` while the clip plays, with `timeupdate` as fallback
    - Keep the `timingFitsClip` check and re-validation at render
    - _Requirements: 2.2, 2.3, 3.1, 3.2, 3.3, 3.4_

  - [x] 2.2 Style the highlight and line announcement
    - Use theme tokens through the shadow root, an AA contrast pair, and no animation under `prefers-reduced-motion`
    - Keep the full text visible and announce the line once on line change, with no per-word live region
    - _Requirements: 3.5, 3.6, 3.7, 3.8_

  - [x]* 2.3 Write tests for the clock and highlight
    - **Property 4: Active word is a function of currentTime**
    - **Validates: Requirements 3.1, 3.3**

- [x] 3. Add seekable words
  - [x] 3.1 Make timed words activatable with keyboard support
    - Extend `ReadalongText` with `onSeek`, roving tab index (one tab stop per line), Left and Right between timed words, Enter and Space to seek
    - Leave words without valid timing as plain text; disable seek while muted or when the clip is unavailable
    - Seek sets `currentTime`, plays if paused, and submits no Answer
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

  - [x]* 3.2 Write tests for seek
    - **Property 5: Seek never produces an Answer**
    - **Validates: Requirements 4.1, 4.3**

- [x] 4. Add the NarrationController
  - [x] 4.1 Build the controller with pause, resume and stop
    - Own one audio element per line; `resume` never creates a new `Audio`
    - Add a visible Pause or Resume control in `Player.tsx`; Pause clears the highlight and keeps position
    - Replace the inline recorded-clip handling in `playLines` with the controller
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [x] 4.2 Handle interruptions and failure
    - Stop on Competing_Surface, node change, mute and unmount
    - Treat an unrequested `pause` event and `visibilitychange` to hidden as Pause with Resume offered and no auto-resume
    - A `pause` event after the element has ended is not an external pause
    - Clip error, unauthorized clip, or a `play()` rejection other than the two below sets `failed`, goes to Silent_Mode and does not retry
    - `NotAllowedError` from `play()` is not `failed`: keep text and Next or choice visible, show a Play control, and retry only when it is activated
    - `AbortError` after the controller's own pause, stop or element replacement reports the requested `paused` or `stopped` state, not `failed`
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 8.3, 8.4, 8.5_

  - [x]* 4.3 Write tests for the controller
    - **Property 7: Pause then resume reuses the audio element**
    - **Validates: Requirements 5.2, 5.3**

- [x] 5. Gate auto-advance on recorded clips
  - [x] 5.1 Change the auto-advance trigger in `playLines`
    - Submit `continue` for `autoAdvance` only when a recorded clip reaches `ended` on the last line
    - Speech `onend` no longer reaches the auto-advance branch; with no audio, failed audio or mute, show text and Next or choice and wait with no timer
    - Update player-core requirement 21 in `.kiro/specs/player-core/requirements.md` in the same PR so the two specs agree (auto-advance only after a recorded clip reaches `ended`), and note the change in `docs/kiro-writeup.md`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [x]* 5.2 Write tests for the auto-advance gate
    - **Property 6: Speech completion never submits an Answer**
    - **Validates: Requirements 7.2, 7.3, 7.4**

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Expose the host API
  - [x] 7.1 Add `pauseNarration()` and the `mp-narration` event to the Element
    - Add the method and the event with detail `{ sessionId, nodeId, state }` only, through the existing `emit` helper in `src/element/mystira-player.tsx`
    - Make mount, unmount and remount leave no playing audio
    - _Requirements: 6.4, 8.6, 8.7, 8.8, 8.11_

  - [x] 7.2 Add the React handle and callback
    - `PlayerHandle.pauseNarration()` through an imperative handle and an `onNarration` callback prop
    - Start narration only after a user gesture and make no other network request for narration
    - _Requirements: 8.1, 8.2, 8.9_

  - [x] 7.3 Update `docs/element-host.md`
    - Document `pauseNarration()`, `mp-narration`, the gesture rule, the media URL rule, and the `music="host"` duck rule (duck on `started` and `resumed`, restore on the other states)
    - State the acceptance levels (a) to (d) and that level (b) is not host integration or pilot acceptance
    - _Requirements: 8.10, 9.1, 9.2, 9.3, 9.4, 9.5_

  - [x]* 7.4 Write tests for the host API
    - **Property 8: Mount cycles leave no playing audio**
    - **Validates: Requirements 6.5, 8.11**

- [x] 8. Acceptance tests
  - [x] 8.1 Write the focused acceptance tests
    - Compiler unit tests: source preference, conflict, mismatch, unresolved placeholder, lines-scene not mapped
    - Component tests with a mocked `HTMLAudioElement`: clock follows `currentTime` and does not move when only time passes; seek sets `currentTime` with no `respond` call; pause and resume use the same element with no new `Audio`; visibility change and external pause; `pauseNarration`; each Competing_Surface stops narration
    - Auto-advance positive test: the last recorded clip of an `autoAdvance` + `continue` scene reaching `ended` submits `continue` exactly once
    - Auto-advance negative tests: no audio, failed audio with speech available, and muted, each with no `respond` call
    - Failure classification: `NotAllowedError` shows Play and is not `failed`; `AbortError` after the controller's own stop reports `stopped`; natural end emits `ended`, not `paused`
    - Element tests: `mp-narration` event sequence with no values in detail; unmount stops audio
    - Accessibility: axe, keyboard roving between timed words, reduced motion
    - One Playwright element-harness check with a short real audio fixture and timings
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.7, 3.1, 3.3, 3.6, 4.1, 4.3, 4.5, 5.3, 6.1, 6.2, 6.3, 6.4, 6.5, 7.2, 7.3, 7.4, 8.4, 8.5, 8.6, 8.7, 8.8, 8.11_

- [x] 9. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional in the Kiro sense. Task 8.1, the focused acceptance tests, is required. The workspace testing rule applies to every test task: show a test plan and wait for approval before writing any test file.
- Property-based tests need a library that is not installed today. Adding one changes `package.json`, which the repo workflow lists as protected, so it needs the user's agreement first; without it, properties 1 to 4 are covered by example-based tests in task 8.1.
- Dependency, not a task here: Baton 9cca1e9d (Spec 5 host integration) maps approved audio and timing into Steps, removes the `MediaBehavior` fallback in `LegacySceneAdapter.cs` only for scenes that meet this contract, calls `pauseNarration()`, listens to `mp-narration`, and keeps `Player:BlazorBridgeEnabled` off until signed-in acceptance.
- Dependency, not a task here: signed-in pilot acceptance (level d) runs the PRD acceptance checks on an approved uploaded bundle in the target environment on desktop and mobile, owned outside this repository.
- Dependency: audio granularity (A or B) is open in workspace PR #5515. This plan implements A only; B needs a Mystira Story YAML schema change.
- Open and not decided here: whether browser speech fallback is offered in an embedded Read to Me Host (Host and Guardian review).
- Completing these tasks reaches level (b) only. It does not make the pilot host-integrated or accepted.
- Product rules (catalogue marker, approval workflow, alignment generation, voice rights, age eligibility, telemetry) stay in `mystira-workspace` and are not copied here.
- A PR that adds specs also updates `docs/kiro-writeup.md` per the repo workflow.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1"] },
    { "id": 3, "tasks": ["2.3", "3.2", "4.1"] },
    { "id": 4, "tasks": ["4.2"] },
    { "id": 5, "tasks": ["4.3", "5.1"] },
    { "id": 6, "tasks": ["5.2"] },
    { "id": 7, "tasks": ["6"] },
    { "id": 8, "tasks": ["7.1"] },
    { "id": 9, "tasks": ["7.2"] },
    { "id": 10, "tasks": ["7.3", "7.4"] },
    { "id": 11, "tasks": ["8.1"] },
    { "id": 12, "tasks": ["9"] }
  ]
}
```
