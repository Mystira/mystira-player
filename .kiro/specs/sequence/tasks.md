# Implementation Plan: sequence

## Overview

Implements the `sequence` interaction: schema and answer types, Engine compilation that preserves item order, an accessible renderer, shared mode integration and tests. All tasks below are complete.

## Tasks

- [x] 1. Define sequence schema and answer types
  - [x] 1.1 Add bounded 3..5 item schema with stable unique IDs and optional image metadata.
    - _Requirements: 1.1, 1.2_
  - [x] 1.2 Add sequence answer typing and validate transformed practice order as an exact permutation.
    - _Requirements: 1.3, 3.5_
- [x] 2. Compile sequence content
  - [x] 2.1 Preserve Engine-supplied item order and keep raw source answers private.
    - _Requirements: 1.4, 2.1, 2.2, 2.3, 2.4, 2.5_
  - [x] 2.2 Gate sequence support through `config.interactions.enabled`.
    - _Requirements: 6.1, 6.2_
- [x] 3. Build the accessible sequence renderer
  - [x] 3.1 Add ordered placement, remaining items, Undo and explicit Done controls.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_
  - [x] 3.2 Support pointer/touch and keyboard operation, focus retention and live announcements.
    - _Requirements: 3.6, 3.7, 5.2_
  - [x] 3.3 Apply density and reduced-motion behavior.
    - _Requirements: 5.1, 5.3, 5.4, 5.5_
- [x] 4. Integrate shared modes
  - [x] 4.1 Reuse Spec 2 open/practice/check behavior, feedback and reveal contract.
    - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - [x] 4.2 Use shared check confirmation and submit stable ordered IDs to the Engine.
    - _Requirements: 4.5, 3.5_
- [x] 5. Verify sequence behavior
  - [x] 5.1 Add schema, compiler, reducer/component and accessibility tests.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 5.2_
  - [x] 5.2 Add property coverage proving no implicit submit and stable item order.
    - _Requirements: 2.2, 3.4_

## Notes

- All tasks are already complete; the checkbox states are unchanged from the earlier version.
- Requirement numbers match the requirements document's own IDs (Requirements 1 to 6).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1", "2.2"] },
    { "id": 2, "tasks": ["3.1", "3.2", "3.3"] },
    { "id": 3, "tasks": ["4.1", "4.2"] },
    { "id": 4, "tasks": ["5.1", "5.2"] }
  ]
}
```
