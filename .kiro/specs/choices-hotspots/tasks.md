# Implementation Plan: choices-hotspots

## Overview

Spec 2 follows the core contracts and continue-only renderer. Specs 3 and 4 depend on the shared machinery defined here.

Requirement references use the numbering in requirements.md. Legacy CH IDs appear in parentheses: CH1 to CH6 are Requirements 1 to 6.

## Tasks

- [x] 0. Review and freeze the approved practice-outcome extension before implementation.
  - [x] 0.1 Freeze the answer-ID-keyed YAML shape, uniqueness/reference validation, and fallback precedence against the approved product behavior and existing Story YAML/Engine contracts.
  - [x] 0.2 Freeze the correct-selection image/line completion rule: authored alt text, accessible text, narration completion or explicit skip before Next, and immediate Next when narration is off or unavailable.
  - _Requirements: 1.6, 1.7, 1.8, 1.9, 1.10, 2.7, 5.6, 5.7, 5.8, 5.9 (legacy CH1.6–CH1.8, CH2.7, CH5.6–CH5.9)_
- [x] 1. Complete choice/hotspot schemas and config gating.
  - [x] 1.1 Validate stable choice/object IDs, labels, positions and practice-local data.
  - [x] 1.2 Enforce check-only schema invariants and attempt/scoring consistency.
  - [x] 1.3 Validate optional answer-ID-keyed practice outcomes and reject unknown or duplicate IDs, duplicate YAML keys, missing image alt text, and any check-node outcome block; align optional hint in the runtime schema.
  - _Requirements: 1.1, 2.1, 3.1, 3.2 (legacy CH1–CH3)_
- [x] 2. Compile the assessment path.
  - [x] 2.1 Keep check answers Engine-private and compile first-attempt check nodes.
  - [x] 2.2 Compile research scenes and lesson results.
  - [x] 2.3 Enforce check back-navigation and unscored follow-up behavior.
  - [x] 2.4 Enable demo assessment and follow-up entry points once their nodes and interactions are supported.
  - _Requirements: 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10 (legacy CH3)_
- [x] 3. Implement shared mode and practice behavior.
  - [x] 3.1 Add the total open/practice/check classifier with check precedence.
  - [x] 3.2 Build practice-local data without raw content answer fields.
  - [x] 3.3 Add choice/object-specific wrong feedback with per-try onWrong, hint and built-in fallbacks; retain gentle shake/low tone, revealAfter and final selection.
  - [x] 3.4 Present an optional changed scene image and explanatory line after a correct practice selection, then require explicit Next.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9 (legacy CH4–CH5)_
- [x] 4. Implement choice and hotspot interactions.
  - [x] 4.1 Render accessible choices and submit stable choice IDs.
  - [x] 4.2 Render accessible hotspot targets and submit stable object IDs.
  - [x] 4.3 Reuse practice behavior and suppress explicit wrong-location marks.
  - _Requirements: 1.2, 1.3, 1.4, 1.5, 2.2, 2.3, 2.4, 2.5, 2.6, 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3, 5.4 (legacy CH1–CH2, CH4–CH5)_
- [x] 5. Implement check confirmation and score feedback.
  - [x] 5.1 Require selection and explicit confirmation.
  - [x] 5.2 Disable submission in flight and preserve request IDs across retries.
  - [x] 5.3 Explain first-attempt and unscored-follow-up behavior.
  - _Requirements: 3.7, 6.1, 6.2, 6.3, 6.4, 6.5 (legacy CH3, CH6)_
- [x] 6. Verify Spec 2 and publish the shared contract.
  - [x] 6.1 Add schema, compiler, component and mode property tests.
  - [x] 6.2 Verify answer privacy, scoring, navigation and config gating.
  - [x] 6.3 Document the mode/feedback API for Specs 3 and 4.
  - [x] 6.4 Cover keyed-feedback precedence, absent outcome fallback, changed-image/line ordering, narration-disabled/failed/stalled access, explicit skip, auto-advance suppression, retry idempotency and check-mode answer privacy.
  - _Requirements: 1.1–1.10, 2.1–2.7, 3.1–3.10, 4.1–4.5, 5.1–5.9, 6.1–6.5, 7.1–7.4 (legacy CH1–CH6)_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["0.1", "0.2"] },
    { "id": 1, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 2, "tasks": ["2.1", "2.2", "2.3", "2.4"] },
    { "id": 3, "tasks": ["3.1", "3.2", "3.3", "3.4"] },
    { "id": 4, "tasks": ["4.1", "4.2", "4.3"] },
    { "id": 5, "tasks": ["5.1", "5.2", "5.3"] },
    { "id": 6, "tasks": ["6.1", "6.2", "6.3", "6.4"] }
  ]
}
```

## Notes

- All tasks are already marked complete in the original file; checkbox states are unchanged by the format migration.
- The dependency graph follows the existing task order only.
- The graph puts each top-level group in one wave, following the existing numbering. It does not claim the sub-tasks within a wave touch different files.
