# Implementation Plan: Spec 7 Seven Interaction Coverage

## Overview

This plan adds pattern, keypad and count after the four core interactions. It begins with a contract review (task 0) and then delivers one type at a time, starting with keypad. Stretch interaction types are never started before the core four pass their tests. Legacy requirement IDs: S7-1 is Requirement 1, through S7-6 as Requirement 6.

## Tasks

- [ ] 0. Review and freeze the first post-core interaction contract before implementation.
  - [ ] 0.1 Verify the current Specs 1–4 acceptance records and record the release's actual enabled-type matrix; do not treat an authored spec or disabled schema variant as accepted support.
  - [ ] 0.2 Compare PRD 07, this spec, Story YAML 2.1, JSON Schema, Zod, node, Answer and `interactions.enabled`; freeze keypad field names, bounds, mode data placement and `unsupported` behavior in a reviewable contract note.
  - [ ] 0.3 Confirm the Fire Door's separately authored core-interaction path and keypad's independent acceptance gate. The contract reviews for pattern and count are repeated at the start of tasks 4.1 and 5.1.
  - _Requirements: 1.4, 1.5, 1.7, 3.1, 6.3, 6.4 (S7-1, S7-3, S7-6)_
- [ ] 1. Record the seven-type capability and release boundary.
  - [ ] 1.1 Publish the supported-type matrix and accepted types for the target release.
  - [ ] 1.2 Confirm the Engine owns progression and check judgment for each new type.
  - _Requirements: 1.6, 1.7, 2.8, 3.6, 5.1, 6.3 (S7-1, S7-5, S7-6)_
- [ ] 2. Extend authored and runtime contracts one type at a time, starting with keypad.
  - [ ] 2.1 Update JSON Schema, Zod schema, node and Answer unions, content format and tech spec together for the type being enabled.
  - [ ] 2.2 Add invalid, disabled and 2.1-backward-compatibility tests for each type.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 6.1 (S7-1, S7-6)_
- [ ] 3. Deliver keypad as a targeted Kiroween addition after the core gates pass.
  - [ ] 3.1 Implement bounded digits, correction and fictional Call label with no device action.
  - [ ] 3.2 Reuse shared modes; test no answer/reference on checks and no raw-digit telemetry.
  - [ ] 3.3 Verify the fire-safety lesson's separately authored core-interaction fallback; keypad is not a submission blocker.
  - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.7, 5.1, 6.3 (S7-3, S7-5, S7-6)_
- [ ] 4. Deliver pattern.
  - [ ] 4.1 First repeat the contract review for pattern (fields, bounds, mode data placement, `unsupported` behavior) before enabling it, then implement visual and optional audio demo/replay, input correction and explicit submission.
  - [ ] 4.2 Reuse shared modes; test no-audio, keyboard, reduced motion and check stimulus boundary.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.9, 2.10, 5.1, 6.1 (S7-2, S7-5, S7-6)_
- [ ] 5. Deliver count.
  - [ ] 5.1 First repeat the contract review for count (fields, bounds, mode data placement, `unsupported` behavior) before enabling it, then implement candidate regions, neutral selection tally and explicit submission.
  - [ ] 5.2 Reuse shared modes; test touch/keyboard, check neutrality and stable IDs.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.7, 5.1, 6.1 (S7-4, S7-5, S7-6)_
- [ ] 6. Prove and announce coverage.
  - [ ] 6.1 Run schema, component, accessibility and end-to-end fixtures for all three types in all modes.
  - [ ] 6.2 Verify a second host through Spec 6 and publish the exact enabled-type matrix.
  - _Requirements: 6.1, 6.2, 6.3 (S7-6)_

## Notes

- All tasks and sub-tasks are required; none are marked optional.
- Each type is enabled only after its own acceptance gate passes, and none starts before the core four pass their tests.
- Task 3.3 keeps the fire-safety lesson's core-interaction fallback, so keypad does not block submission.
- Tests are written as a separate step after implementation, with a test plan approved first.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["0.1"] },
    { "id": 1, "tasks": ["0.2"] },
    { "id": 2, "tasks": ["0.3"] },
    { "id": 3, "tasks": ["1.1", "1.2"] },
    { "id": 4, "tasks": ["2.1"] },
    { "id": 5, "tasks": ["2.2"] },
    { "id": 6, "tasks": ["3.1"] },
    { "id": 7, "tasks": ["3.2"] },
    { "id": 8, "tasks": ["3.3"] },
    { "id": 9, "tasks": ["4.1"] },
    { "id": 10, "tasks": ["4.2"] },
    { "id": 11, "tasks": ["5.1"] },
    { "id": 12, "tasks": ["5.2"] },
    { "id": 13, "tasks": ["6.1"] },
    { "id": 14, "tasks": ["6.2"] }
  ]
}
```
