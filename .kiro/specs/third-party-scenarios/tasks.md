# Implementation Plan: Third-Party Scenario Embedding

## Overview

All items are open. Spec 6 is an optional reusable-product track after the shared renderer and element contract exist; it is not part of the Kiroween interaction cap or the Blazor parity gate.

## Tasks

- [ ] 1. Freeze the portable integration contract.
  - [ ] 1.1 Define versioned package exports, runtime schemas, capability negotiation and compatibility policy.
  - [ ] 1.2 Define seat/role, current-participant permissions, session mode, waiting/aggregate/resolved states and ordered update revision.
  - [ ] 1.3 Define optional host update subscription and cleanup; preserve polling/refresh via `resumeSession` as fallback.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4 (legacy R1–R3)_

- [ ] 2. Implement action and synchronization behavior.
  - [ ] 2.1 Handle idempotent submissions, pending/accepted/rejected/resolved states, conflict refresh and out-of-order updates.
  - [ ] 2.2 Implement turn, facilitator and vote presentation while leaving quorum, deadlines, ties and branching to the host engine.
  - [ ] 2.3 Test two participants, duplicate taps, concurrent actions, late join, disconnect/reconnect and remount.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4 (legacy R2–R3)_

- [ ] 3. Make the element portable and extensible.
  - [ ] 3.1 Build a plain-HTML adapter/sample with no Mystira Identity, APIs or authored YAML.
  - [ ] 3.2 Add bounded, versioned host scene-stage and action extensions with typed unsupported fallback and no executable authored content.
  - [ ] 3.3 Test media ownership, captions/transcripts, focus, localization, reduced motion, cleanup and host URL/style isolation.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 4.1, 4.2, 4.3, 4.4, 5.1, 5.2, 5.3, 5.4, 5.5 (legacy R1, R4–R5)_

- [ ] 4. Prove third-party use and publish guidance.
  - [ ] 4.1 Build a second, unrelated host sample and run a real two-client turn/vote browser flow.
  - [ ] 4.2 Document adapter recipes, transport ownership, security/privacy boundary, version upgrades and license/asset/brand terms.
  - [ ] 4.3 Record limitations and release evidence before claiming third-party multiplayer support.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.4, 5.1, 5.2, 5.3, 5.4, 5.5 (legacy R1–R5)_

## Notes

- Every item is open. No checkbox state was changed in the format migration.
- Requirement references use the new acceptance-criterion numbers; legacy requirement IDs are in parentheses.
- Spec 6 is separate from the Kiroween scope and from Spec 5's Blazor migration.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["2.1"] },
    { "id": 4, "tasks": ["2.2"] },
    { "id": 5, "tasks": ["2.3"] },
    { "id": 6, "tasks": ["3.1"] },
    { "id": 7, "tasks": ["3.2"] },
    { "id": 8, "tasks": ["3.3"] },
    { "id": 9, "tasks": ["4.1"] },
    { "id": 10, "tasks": ["4.2"] },
    { "id": 11, "tasks": ["4.3"] }
  ]
}
```
