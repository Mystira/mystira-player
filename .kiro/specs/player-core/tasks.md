# Implementation Plan

## Overview

Tasks are grouped by implementation boundary. Checked items are present in the current feature branch and have been verified; unchecked items remain. This core list covers Requirements 1–12 and 16–21 only.

## Tasks

### Four-spec scope and cleanup

- [x] 1. Align core requirements, design and tasks with the four-spec boundary.
  - [x] 1.1 Confirm four total specs: player-core; choices/hotspots; sequence; inspect.
  - [x] 1.2 Assign shared practice/check behavior and assessment/research flow to Spec 2.
  - [x] 1.3 Move assessment/research/result compilation, practice answers, check-specific schema/scoring and shared mode/check-confirmation design to Spec 2.
  - [x] 1.4 Reconcile the core task list with the corrected requirements and design.

### Implementation tasks

- [x] 2. Create the app scaffold and test runner.
  - [x] 2.1 Configure Vite, React 19, strict TypeScript and pnpm.
  - [x] 2.2 Add the root module entry and local runtime configuration.
  - [x] 2.3 Configure Vitest and verify the build and test command.
  - Requirements: 1
- [x] 3. Complete runtime schemas and Engine contracts.
  - [x] 3.1 Define core Engine, Step, answer, player and error types without childId.
  - [x] 3.2 Add base node schemas, character-slot validation and enabled-interaction validation.
  - [x] 3.3 Complete the Story YAML 2.1 schema against the JSON schema.
  - [x] 3.4 Add core schema, required-field and round-trip coverage.
  - [x] 3.5 Run the core node and story round-trip properties.
  - Requirements: 2–4
- [x] 4. Complete the continue-only LocalEngine path.
  - [x] 4.1 Compile supported basic scenes with narrator fallback.
  - [x] 4.2 Select the configured profile version and expose the chosen scene.
  - [x] 4.3 Map core scene fields, including music.
  - [x] 4.4 Complete generic session safety; practice/check answers belong to Spec 2.
  - [x] 4.5 Verify idempotency, stale-version conflicts and previous-scene navigation.
  - [x] 4.6 Complete start-node selection, failed-answer history and session end.
  - [x] 4.7 Add compiler/session property tests.
  - [x] 4.8 Let a `child_chooses` profile select a lesson piece from engine-provided starts.
  - Requirements: 5, 6, 8
- [x] 5. Build the engine-agnostic scene player and navigation.
  - [x] 5.1 Add the player root and render nodes from the Engine interface.
  - [x] 5.2 Render image/video media and video end/skip behavior.
  - [x] 5.3 Render characters, unique slots, reactions and reduced motion.
  - [x] 5.4 Render dialogue, recorded audio, speech synthesis, replay and fallback.
  - [x] 5.5 Render overlays and task text on core scene nodes.
  - [x] 5.6 Add visible, keyboard-operable Next and conditional Back.
  - [x] 5.7 Test renderer components and fallback paths.
  - Requirements: 9–12
- [x] 6. Add grown-up notes, age density and audio lifecycle.
  - [x] 6.1 Show rationale notes only in permitted grown-up/demo contexts.
  - [x] 6.2 Apply age-group sizing and narration defaults.
  - [x] 6.3 Stop audio, speech and video on node change or unmount; abort in-flight Engine requests on unmount or session switch.
  - [x] 6.4 Test visibility, density and cleanup.
  - Requirements: 16–18
- [x] 7. Add demo controls and the Manor visual system.
  - [x] 7.1 Add local-demo profile switch and notes toggle outside the player.
  - [x] 7.2 Implement theme tokens, Manor theme and CSS Modules.
  - [x] 7.3 Verify contrast and reduced-motion styling.
  - [x] 7.4 Test demo visibility, controls and contrast.
  - [x] 7.5 Assign assessment and follow-up entry-point enablement to Spec 2 task 2.4; keep unsupported options disabled in core.
  - Requirements: 19–20
- [x] 8. Implement configurable scene auto-advance.
  - [x] 8.1 Finalize the content field and update JSON schema, Zod schema and docs.
  - [x] 8.2 Advance only continue scenes after dialogue; retain visible Next.
  - [x] 8.3 Test enabled, disabled, non-continue and unavailable-audio cases.
  - Requirements: 21
- [x] 9. Run the core acceptance pass.
  - [x] 9.1 Validate core Manor content against the final schema.
  - [x] 9.2 Run typecheck, core tests, build and accessibility harness.
  - [x] 9.3 Map every core requirement to implementation and verification evidence in `verification.md` under the continue-only scope.
  - Requirements: 1–12, 16–21

## Notes

- Task numbers, task text and checkbox states are tracked by ID and must not change.
- Requirement references use the numbering in `requirements.md`.
- Practice/check answers, assessment and research flow belong to Spec 2.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "1.4"] },
    { "id": 1, "tasks": ["2.1", "2.2", "2.3"] },
    { "id": 2, "tasks": ["3.1", "3.2", "3.3", "3.4", "3.5"] },
    { "id": 3, "tasks": ["4.1", "4.2", "4.3", "4.4", "4.5", "4.6", "4.7", "4.8"] },
    { "id": 4, "tasks": ["5.1", "5.2", "5.3", "5.4", "5.5", "5.6", "5.7"] },
    { "id": 5, "tasks": ["6.1", "6.2", "6.3", "6.4"] },
    { "id": 6, "tasks": ["7.1", "7.2", "7.3", "7.4", "7.5"] },
    { "id": 7, "tasks": ["8.1", "8.2", "8.3"] },
    { "id": 8, "tasks": ["9.1", "9.2", "9.3"] }
  ]
}
```
