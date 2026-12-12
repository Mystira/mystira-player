# Design Document: Legacy Story Compatibility

## Overview

Spec 5 follows the four Kiroween specs. It extends their `Engine`/`Step` contract for old-story playback, then embeds the same player in Blazor. It does not move account, inventory, journal, AI guide, or awards state into this public package. The current Blazor game-session services remain authoritative during migration.

Keep Mystira story YAML as the authored format. Add a host adapter for the old app's scene/session DTOs; do not make the player parse a private Blazor DTO directly.

## Architecture

```mermaid
flowchart LR
  B[Blazor page and chrome] --> E[mystira-player element]
  B --> A[HostEngine adapter]
  E -->|Engine calls| A
  A --> S[Existing session services and API]
  E -->|sanitized lifecycle events| B
  B --> M[Host media renderer and resolver]
  M --> E
```

Use the old app's `GameSessionService` and `GameFlowService` through a narrow Blazor JS-interop bridge first; an authorized API transport may later implement the same adapter contract. The element sees only `Engine` methods and validated `Step` values. Keep bearer tokens and account IDs out of the element. A host-owned media resolver maps protected and content-relative asset references before returning a step. The adapter retains the exact branch object, compass axis/direction/delta and verified displayed index for `HandleChoiceAsync`; sanitized element events never carry those values.

### Host responsibilities and events

Blazor keeps the header, pause/resume and exit confirmation, AI guide, inventory/journal/roll rail, music and text settings, awards, account/profile controls, auth, and telemetry. `mp-node-enter`, `mp-answer`, `mp-complete`, `mp-unsupported-node`, and `mp-error` are integration signals; the host reads authoritative session state from its services. Keep `mp-answer` free of answer values. The host supplies theme tokens, `music="host"`, and notes visibility. The element changes no host route or history.

The host selects and assigns profile, guest and AI players before start. Its existing AI player service remains responsible for AI turns; the adapter gates human actions while it acts and resumes from the authoritative scene. The player receives only presentation-safe character identity and turn state. The host also retains the empty-session page, transition/loading state, exit confirmation and navigation lock. `mp-complete` triggers host completion/finalization once, then existing awards routing; it is not itself proof that badges were awarded.

### Audio ownership

Audio has one owner per channel. Blazor's `SceneAudioOrchestrator` owns background music, scene cues, media-action coordination and narration when the legacy audio path is active. The player renders Markdown and word timing/highlight controls and delegates play, stop and seek to a host audio bridge in that mode. If player-owned narration is selected later, host narration is disabled for that scene and the same stop-on-transition contract applies. Host settings supply volume, text size, narration preference and mute state. The bridge handles first-gesture unlock and must not replay a clip on remount.

## Components and Interfaces

### Compatibility input

The source-level coverage inventory is in [source-audit.md](source-audit.md). It does not replace the fixture-backed matrix required before migration.

Normalize `narrative`, `choice`, `roll`, `special`, the app-domain scene names, and numeric wire values through an explicit, tested mapping table. Preserve the original value in diagnostics. A value with no behavior-preserving mapping produces `unsupported`; it never silently becomes `continue`. Roll and choice values map to their existing interactions and are not `unsupported`.

Initial cases to verify against the integration branch:

| Old surface | Proposed player handling | Evidence to capture |
|---|---|---|
| Narrative and choice scenes | Existing scene and choice interactions | Branch destinations, final-scene behavior |
| Roll scenes | New legacy roll interaction | Target, returned value, outcome branches, remount |
| Special scenes | Direct scene or host-stage extension after classification | Effects, completion, media |
| `stage3d` and `model3d` | Host-stage extension inside the player box | Poster, focus, URL/CORS, cleanup |
| App-domain and numeric scene types | Explicit DTO normalization | Raw type and behavior-preserving mapping |
| Character assignments and AI turns | Host session and AI player service; scene speaker/portrait in player | Profile/guest/AI attribution, disabled human input on AI turn |
| Narration, media and audio cues | Player text/timing controls with host audio orchestration | Word seek/highlight, ducking, unlock, SFX, volume and cleanup |
| Rewind | Unavailable until host checkpoint API exists | Current page handler is a no-op; `canGoBack=false` |
| Completion and awards | Player terminal state; host finalization and awards route | One completion/finalization, guest and age eligibility |

### Roll protocol

Add `roll` as a legacy capability, separate from the four contest interaction types. The proposed runtime shape is in Data Models.

1. A ready step shows the target and Roll control. The player submits `RollAnswer` with one stable `answerRequestId` and disables a second roll while pending.
2. The host engine performs or reproduces the existing roll computation and returns the **same scene ID** in a resolved step with a higher version. It records the result in host session state. The player animates to the returned value; reduced motion shows it immediately. It does not derive `success` locally.
3. Continue sends `{ kind: 'continue' }`. The host engine applies the old success/failure branch rules, including the no-forward-path completion case, and returns the next step or terminal state.
4. A repeated request ID returns the same resolved step. Resume after remount returns the resolved state without rerolling.

Story completion needs a distinct terminal node or an explicit completed-step state; the assessment `result` node is score-specific and must not be reused as a generic ending. The terminal representation must have no active Next action, allow the host's end CTA, and emit `mp-complete` once per completed session. Continue on a ready roll is rejected until the roll resolves.

The current Blazor page computes a roll outcome and passes a boolean to `ContinueFromRollAsync`; the adapter must preserve that behavior initially while moving the player-facing decision behind `Engine`. Whether the long-term RNG moves to the server is a separate backend decision.

### Special and 3D extension

Inventory actual `special`, `stage3d`, and `model3d` fixtures first. A special scene that uses ordinary media and Continue can normalize to a scene node only after its distinct effects and completion behavior are accounted for. For a scene requiring host-specific rendering, use a named scene-stage extension owned by Blazor within the player's bounded 16:9 stage. The player retains dialogue, navigation, loading/error state, focus, and audio lifecycle. The host extension receives a validated presentation descriptor and resolves its own assets; it cannot select the next scene. Missing extensions produce a recoverable unsupported state and event.

## Data Models

Proposed runtime shape for the roll interaction and answer:

```ts
type RollInteraction = {
  type: 'roll';
  target?: number;
  state: 'ready' | 'resolved';
  result?: { value: number; success: boolean; message: string };
};
type RollAnswer = { kind: 'roll' };
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Unmapped scene types never become continue

For any legacy scene-type value (string or numeric) that has no behavior-preserving mapping to a player scene or interaction, the adapter returns an unsupported result carrying the scene ID and raw type, and does not produce an ordinary narrative or `continue` step. Values that map to an existing interaction, such as roll and choice, are not unsupported.

**Validates: Requirements 2.2, 2.3, 2.5**

### Property 2: Scene identity and branches are preserved

For any valid legacy scene, the step produced by the adapter keeps the scene ID, branch destinations, authored branch order, and compass metadata of the source scene.

**Validates: Requirements 2.4, 2.7**

### Property 3: Repeated answer request returns the same outcome

For any answer submitted with a given `answerRequestId`, submitting it again returns the same step and records and navigates only once.

**Validates: Requirements 3.4, 4.6**

### Property 4: Roll resolution is stable across remount

For any resolved roll, resuming after a remount returns the same resolved step (same scene ID, same result) without rolling again.

**Validates: Requirements 4.3, 4.7**

### Property 5: Continue on a ready roll is rejected

For any roll step in the `ready` state, a Continue answer is rejected and the step does not advance.

**Validates: Requirements 4.3, 4.5**

### Property 6: Terminal state is reported once

For any completed session, the host receives exactly one completion notification, and the terminal step has no active Next action.

**Validates: Requirements 3.5, 3.6, 6.12**

### Property 7: Lifecycle events carry no answer values

For any answer, the emitted `mp-answer` event payload contains no answer value and no child profile detail.

**Validates: Requirements 6.2**

## Error Handling

- Unmapped or behaviorally distinct scene type: return `unsupported` with the scene ID and raw type; do not advance (see Compatibility input).
- Missing scene-stage extension: show a recoverable unsupported state and emit `mp-unsupported-node`; do not skip the scene.
- Continue on a ready roll is rejected until the roll resolves.
- Existing authored roll routes may have missing branches or self-loops; preserve the old defensive completion rule and test it.
- Some legacy scene types are app-domain names or numeric values rather than the four StoryGenerator names. Keep raw-type evidence and avoid lossy fallback.
- A 3D host renderer must respect the player's stage bounds and cleanup contract; a poster alone is a fallback, not equivalent 3D playback.
- Client-side roll computation matches today's app but does not make server scoring authoritative. Keep that distinction explicit in the matrix.

## Testing Strategy

The matrix records each old capability, fixture, mapping, expected result, implementation owner, and test. Use non-sensitive fixtures from `mystira-workspace/apps/story-generator/test-data` plus sanitized API snapshots that exercise numeric scene types and session state. Compare old and new paths on IDs, branch destinations, rolls, player attribution, choice index/compass, pause/resume, completion/finalization, media, narration timing and accessibility. Record current Rewind as unavailable. Test a real Blazor harness with mount/unmount/remount and signed-in acceptance before switching the host flag. Do not label the player fully backward compatible until this gate passes.

Properties 1 to 7 above cover pure adapter and engine logic and are candidates for future property-based tests (no property-testing library is installed yet, for example fast-check), run for at least 100 iterations each and tagged `Feature: legacy-story-compatibility, Property N`. Host integration, media, audio, 3D rendering and accessibility are checked with fixture replays and the Blazor harness, not property tests.
