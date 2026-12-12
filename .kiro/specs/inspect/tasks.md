# Implementation Plan: inspect

## Overview

Spec 4 inspect interaction: schema, fictional fixtures, renderer, shared-mode integration and verification. All tasks are complete.

## Tasks

- [x] 1. Define inspect schema and answer types
  - [x] 1.1 Add document kinds, part roles, 3..8 unique parts and optional image metadata.
    - _Requirements: 1.1 (legacy 1.1), 1.2 (legacy 1.2), 1.4 (legacy 1.4)_
  - [x] 1.2 Validate `minMarks` and transformed practice flags; keep raw answers Engine-private.
    - _Requirements: 1.3 (legacy 1.3), 4.3 (legacy 4.3), 4.4 (legacy 4.4)_
- [x] 2. Add fictional inspect fixtures
  - [x] 2.1 Use invented identities and reserved `.example` domains only.
    - _Requirements: 1.5 (legacy 1.5)_
  - [x] 2.2 Render link/button roles as inert document parts.
    - _Requirements: 5.4 (legacy 5.4)_
- [x] 3. Build the inspect renderer
  - [x] 3.1 Render message/page/sign hierarchy and toggle part selection.
    - _Requirements: 2.1 (legacy 2.1), 2.2 (legacy 2.2), 2.3 (legacy 2.3)_
  - [x] 3.2 Add minimum-count Done behavior and the explicit empty-selection action for `minMarks: 0`.
    - _Requirements: 2.5 (legacy 2.5), 3.1 (legacy 3.1), 3.2 (legacy 3.2)_
  - [x] 3.3 Support keyboard use, focus retention, selected-state semantics and status announcements.
    - _Requirements: 2.4 (legacy 2.4), 5.1 (legacy 5.1), 5.2 (legacy 5.2), 5.3 (legacy 5.3), 5.5 (legacy 5.5)_
- [x] 4. Integrate shared modes
  - [x] 4.1 Reuse Spec 2 open/practice/check behavior, feedback and reveal contract.
    - _Requirements: 4.1 (legacy 4.1), 4.2 (legacy 4.2), 4.3 (legacy 4.3)_
  - [x] 4.2 Use shared check confirmation and submit stable part IDs to the Engine.
    - _Requirements: 3.3 (legacy 3.3), 3.4 (legacy 3.4), 6.1 (legacy 6.1), 6.2 (legacy 6.2)_
- [x] 5. Verify inspect behavior
  - [x] 5.1 Add schema, renderer, mode, accessibility and safety tests.
    - _Requirements: 1.4 (legacy 1.4), 2.2 (legacy 2.2), 4.2 (legacy 4.2), 5.2 (legacy 5.2), 5.4 (legacy 5.4)_
  - [x] 5.2 Add property coverage for selection determinism and explicit-only submission.

## Notes

- All tasks are already complete; this file was migrated to the Kiro format without changing task numbers, text or checkbox states.
- The Requirements lines reference the requirement IDs of this spec's requirements.md, shown with their legacy IDs in parentheses.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2"] },
    { "id": 4, "tasks": ["3.1"] },
    { "id": 5, "tasks": ["3.2"] },
    { "id": 6, "tasks": ["3.3"] },
    { "id": 7, "tasks": ["4.1"] },
    { "id": 8, "tasks": ["4.2"] },
    { "id": 9, "tasks": ["5.1"] },
    { "id": 10, "tasks": ["5.2"] }
  ]
}
```
