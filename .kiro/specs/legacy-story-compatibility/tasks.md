# Implementation Plan: Legacy Story Compatibility

## Overview

Spec 5 follows the four Kiroween specs and is the gate for replacing the old Blazor story surface. Mark an item done only with linked fixture/test or hosted evidence. The source inventory and working matrix are in [source-audit.md](source-audit.md) and [compatibility-matrix.md](compatibility-matrix.md); the matrix is not frozen until actual API captures and the missing case inventory are supplied.

Requirement references use the numbering in `requirements.md` (Requirement N, criterion N.M).

## Tasks

- [ ] 1. Inventory the live Blazor story contract and record a compatibility matrix.
  - [x] 1.1 Refresh `source-audit.md` against the integration branch: scene-type names/numeric values, DTO shapes, roll/special/3D semantics, session transitions, assignments, AI turns, narration, audio, settings and awards. Confirm the current no-op Rewind handler.
  - [ ] 1.2 Select non-sensitive story fixtures and sanitized API snapshots, including roll, special, 3D, branching, and terminal paths.
  - [ ] 1.3 Mark every case supported, host-rendered, unsupported, or not applicable; reconcile the PRD's blanket compatibility claim.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8 (legacy Requirement 1)_

- [ ] 2. Build and test the legacy-to-`Step` adapter.
  - [ ] 2.1 Normalize YAML and current Blazor DTO scene-type vocabularies without silent narrative fallback.
  - [ ] 2.2 Map IDs, branches, ordered choices, compass metadata, active character/portrait, Markdown, narration timing, music/SFX cues, media and exit state; resolve relative and protected media references.
  - [ ] 2.3 Add table-driven fixtures for every in-scope type and a typed unsupported result for unknown behavior.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9 (legacy Requirement 2)_

- [ ] 3. Preserve old story lifecycle through the host engine.
  - [ ] 3.1 Bridge start/resume/respond to existing authorized session services.
  - [ ] 3.2 Follow branch destinations and preserve pause/resume; expose Back only after an authoritative host checkpoint contract exists, and add a generic terminal representation distinct from assessment results.
  - [ ] 3.3 Add idempotency, stale-version, terminal, unmount/remount, and failure-path contract tests.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9 (legacy Requirement 3)_

- [ ] 4. Add the roll capability.
  - [x] 4.1 Extend the interaction/answer/node schemas with ready and resolved roll states behind an explicit capability flag. `src/schema/node.test.ts` covers validation and gating.
  - [x] 4.2 Render roll, returned outcome, Continue, focus movement, and reduced-motion fallback. `src/player/Player.test.tsx` covers the ready-to-resolved flow; reduced-motion CSS keeps the static outcome visible.
  - [ ] 4.3 Map the existing roll computation and success/failure navigation into the host engine, including malformed-branch fallback.
  - [ ] 4.4 Test stable request IDs, retry, remount after resolution, and no double roll or branch navigation.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8 (legacy Requirement 4)_

- [ ] 5. Handle special scenes and 3D media.
  - [ ] 5.1 Classify actual special and 3D fixtures by behavior before choosing direct rendering or a host scene-stage extension.
  - [ ] 5.2 Implement the bounded extension with poster/fallback, accessible focus, asset resolution, and cleanup.
  - [ ] 5.3 Test missing-extension recovery and continuity through the next scene.
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5 (legacy Requirement 5)_

- [ ] 6. Embed the player in Blazor without moving host chrome into it.
  - [ ] 6.1 Add a Blazor wrapper and JS-interop host engine bridge; supply theme, notes permission, media resolver and authorized session context.
  - [ ] 6.2 Wire sanitized lifecycle events to existing host services for rails, guide, settings, music, telemetry, exit and awards; preserve profile/guest/AI assignments and gate human input on AI turns.
  - [ ] 6.3 Test no element-owned API calls, host URL changes, CSS leakage, sensitive event payloads, or audio after unmount.
  - [ ] 6.4 Connect host audio orchestration to narration word seek/highlight, scene cues and media actions with one audio owner per channel; preserve host volume/text settings and first-gesture unlock.
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12 (legacy Requirement 6)_

- [ ] 7. Run the compatibility and release gate.
  - [ ] 7.1 Replay matched old/new fixture paths and compare scene/branch/roll/session outcomes, choice index/compass, player attribution, AI turns and finalization.
  - [ ] 7.2 Run element and Blazor harness accessibility, media, retry, mount/remount, and reduced-motion checks.
  - [ ] 7.3 Deploy behind a reversible host flag and obtain signed-in story acceptance; record any remaining unsupported cases and narrow the public claim accordingly.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 5.1, 5.2, 5.3, 5.4, 5.5, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8 (legacy Requirements 1–7)_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.2"] },
    { "id": 1, "tasks": ["1.3"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2"] },
    { "id": 4, "tasks": ["2.3"] },
    { "id": 5, "tasks": ["3.1"] },
    { "id": 6, "tasks": ["3.2"] },
    { "id": 7, "tasks": ["3.3"] },
    { "id": 8, "tasks": ["4.3"] },
    { "id": 9, "tasks": ["4.4"] },
    { "id": 10, "tasks": ["5.1"] },
    { "id": 11, "tasks": ["5.2"] },
    { "id": 12, "tasks": ["5.3"] },
    { "id": 13, "tasks": ["6.1"] },
    { "id": 14, "tasks": ["6.2"] },
    { "id": 15, "tasks": ["6.3"] },
    { "id": 16, "tasks": ["6.4"] },
    { "id": 17, "tasks": ["7.1"] },
    { "id": 18, "tasks": ["7.2"] },
    { "id": 19, "tasks": ["7.3"] }
  ]
}
```

## Notes

- Checkbox states are unchanged from the previous version. Tasks 1.1, 4.1 and 4.2 are done and are left out of the dependency graph because it lists incomplete tasks only.
- The graph follows the existing task numbering, one task per wave. It does not claim any parallelism the plan did not already state.
- Task 7 lists every requirement because the original plan referenced Requirements 1–7.
- Narration timing, highlight and word-tap seek (tasks 2.2 and 6.4) depend on the Player contract in the [Read to Me pilot spec](../read-to-me-pilot/requirements.md): timing compilation rules, `pauseNarration()` and the `mp-narration` event. Its design lists the host adapter items proposed for Baton 9cca1e9d.
