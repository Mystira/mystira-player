# Requirements Document

## Introduction

This is Spec 5. Specs 1–4 build the Kiroween player and its four core interaction types. This spec makes the same player usable inside the existing Mystira Blazor app for stories the app already plays. It is a separate compatibility release gate; the existence of this plan does not make the current build compatible.

The source of truth is the current Blazor `GameSessionPage`, `SceneActionPanel`, `RollScene`, `SceneMediaDisplay`, `GameSessionService`, and scene DTOs in `mystira-workspace`, together with representative, non-sensitive story fixtures. The compatibility matrix must be refreshed against the integration branch when work begins. The new player remains a renderer driven by an `Engine`; Blazor owns its account, session services, page chrome, AI guide, inventory, journal, settings, and awards.

## Glossary

- **Player**: The `<mystira-player>` custom element that renders scenes and interactions and is driven by an Engine.
- **Element**: Another name for the Player as embedded in the Blazor page.
- **Engine**: The interface the Player talks to; it decides what comes next and whether an answer is right.
- **Host_Engine**: The Engine adapter supplied by the Blazor host that uses the existing authorized session services.
- **Host**: The existing Blazor app, including its page, session services, chrome, and settings.
- **Adapter**: The component that maps legacy story YAML and Blazor scene DTOs to Player steps.
- **Compatibility_Matrix**: The record of each old capability, fixture, mapping, expected result, implementation owner, and test, kept in `compatibility-matrix.md`.
- **Compatibility_Review**: The inventory and testing of the current Blazor story player's behavior.
- **Acceptance_Suite**: The tests that replay matched paths through the old and embedded players.
- **Scene_Stage_Extension**: A bounded, accessible area inside the Player's stage in which the Host renders a scene that needs host-specific rendering.
- **Roll_Scene**: A legacy scene in which the child rolls and sees an outcome before continuing.
- **Step**: A validated value the Engine returns for the Player to render.
- **Unsupported_Result**: A typed result that carries the scene ID and raw type of a scene the Adapter cannot represent.

## Requirements

### Requirement 1: Evidence-based compatibility boundary (Requirement 1)

**User Story:** As a maintainer, I want a measured compatibility matrix, so that a format claim is not mistaken for playback equivalence.

#### Acceptance Criteria

1. THE Compatibility_Review SHALL inventory scene types, media forms, navigation rules, session states, and player-visible interactions supported by the current Blazor story player.
2. THE Compatibility_Review SHALL test representative legacy YAML and actual API/DTO shapes, including string and numeric scene-type values, without using real child data.
3. FOR EACH inventoried case, THE Compatibility_Matrix SHALL record `supported`, `host-rendered`, `unsupported`, or `not applicable`, with a fixture and test or a documented reason.
4. THE Compatibility_Matrix in-scope set SHALL include every scene behavior the current Blazor app can play for an authorized story, and a difficult case cannot be omitted to make the gate pass.
5. WHEN every in-scope case is supported or host-rendered and the integration acceptance tests pass, THE project SHALL be permitted to claim full Blazor playback compatibility.
6. IF an in-scope case is not supported or host-rendered, or an integration acceptance test fails, THEN THE project SHALL state the narrower supported subset in its public wording.
7. THE Compatibility_Review SHALL distinguish a visible control from working behavior.
8. WHILE the audited Rewind handler is a no-op pending an authoritative checkpoint contract, THE Compatibility_Matrix SHALL NOT imply working rewind.

### Requirement 2: One content contract and a legacy adapter (Requirement 2)

**User Story:** As a host developer, I want existing content and session DTOs mapped to the player without rewriting stories.

#### Acceptance Criteria

1. THE Adapter SHALL accept the existing story YAML 2.0/2.1 fields and the Blazor API's scene DTOs without requiring a second authored content format.
2. THE Adapter SHALL map legacy scene-type names and numeric values to explicit player behavior and preserve the raw type for diagnostics.
3. IF a legacy scene type has behavior distinct from an ordinary narrative scene, THEN THE Adapter SHALL NOT turn it into an ordinary narrative scene.
4. THE Adapter SHALL preserve scene IDs, branch destinations, media references, narrator text, character identity, and allowed back/exit state.
5. IF a scene cannot be represented, THEN THE Adapter SHALL return an Unsupported_Result with the scene ID and raw type and SHALL NOT advance past that scene.
6. THE Adapter SHALL resolve relative assets against the content base and allow the Host to resolve protected media through its existing service.
7. THE Adapter SHALL preserve branch identity, authored order and compass metadata.
8. WHEN a choice is recorded, THE Host SHALL validate the displayed choice index against the ordered choices before recording it.
9. THE Adapter SHALL preserve active character identity, portrait, scene tone, Markdown text, narration word timings, scene music and sound-effect cues where present.

### Requirement 3: Legacy story navigation and lifecycle (Requirement 3)

**User Story:** As a child, I want an embedded story to resume and finish where the current app would.

#### Acceptance Criteria

1. THE Host_Engine SHALL use the existing authorized session as the authority for start, resume, current scene, branch choice, pause/resume, and completion.
2. WHERE the Host supports an authoritative checkpoint operation, THE Host_Engine SHALL expose Back; the current Blazor Rewind handler is a no-op.
3. WHEN a choice is submitted, THE Host_Engine SHALL follow the selected branch's destination and preserve the current app's player attribution and choice ordering.
4. WHEN a request is retried with the same `answerRequestId`, THE Host_Engine SHALL return the same outcome without recording or navigating twice.
5. WHEN the session is completed or no forward path exists, THE Player SHALL show a terminal state and notify the Host once.
6. WHEN the Player shows a terminal state, THE Player SHALL show no active Next control into a dead end.
7. WHEN an embedded Player unmounts and remounts, THE Host SHALL resume the same session without changing the Blazor page URL or losing the current scene.
8. THE Host SHALL preserve character-to-player assignments, including profile, guest and AI turns.
9. WHILE the existing AI player service acts during an AI turn, THE Host SHALL prevent human submission.

### Requirement 4: Roll scenes (Requirement 4)

**User Story:** As a child, I want to play an existing roll scene in the shared player and see the outcome before continuing.

#### Acceptance Criteria

1. WHEN a Roll_Scene is shown, THE Player SHALL render a roll prompt, accessible roll control, animated or reduced-motion result, target when applicable, outcome message, and Continue control.
2. WHEN the child rolls, THE Player SHALL submit a `roll` answer once.
3. WHEN a `roll` answer is submitted, THE Host_Engine SHALL determine or reproduce the legacy roll result and success state and return a resolved Step.
4. THE Player SHALL NOT choose the branch or compute success from the target.
5. WHEN the resolved roll is continued, THE Host_Engine SHALL choose the existing success/failure branch, including the current app's no-forward-path handling.
6. THE Host_Engine SHALL treat the roll and Continue requests as idempotent.
7. WHEN the Player remounts after a roll is resolved, THE Player SHALL show the same result rather than rolling again.
8. WHERE the roll capability is enabled, THE Player SHALL offer the roll interaction, and the roll interaction SHALL be tested independently of the four Kiroween interaction types.

### Requirement 5: Special scenes and 3D media (Requirement 5)

**User Story:** As a host developer, I want the shared player to keep a story playable when it reaches a special or 3D scene.

#### Acceptance Criteria

1. THE Compatibility_Matrix SHALL classify the actual `special` scene behaviors and each currently used 3D media form before a renderer is assigned.
2. THE Player SHALL render supported special scenes directly or reserve a Scene_Stage_Extension for a Host renderer.
3. THE Player SHALL preserve session continuity when a scene needs a Host renderer and SHALL NOT hand the child to an unrelated page.
4. WHEN the Host supplies a 3D renderer, THE Player SHALL preserve a poster or accessible fallback, focus behavior, media cleanup on node change and unmount, and the Host's media URL and CORS rules.
5. IF a required Host renderer is unavailable, THEN THE Player SHALL show an explicit, recoverable unsupported state, notify the Host, and not skip the scene.

### Requirement 6: Blazor embedding boundary (Requirement 6)

**User Story:** As a Blazor maintainer, I want one embedded player that coexists with the current app's services and chrome.

#### Acceptance Criteria

1. THE Blazor page SHALL mount `<mystira-player>` and provide its Engine adapter, theme, media resolver, and authorized session context through the documented embedding contract.
2. THE Element SHALL emit node, answer, completion, unsupported, and error events with no answer values or child profile details in telemetry event payloads.
3. THE Host SHALL own account authentication, permissions, navigation lock, exit/pause controls, AI guide, inventory, journal, roll log, settings, and awards.
4. THE Element SHALL NOT duplicate the Host-owned features listed in criterion 3.
5. THE Element SHALL make no independent API requests, alter no Host URL or history, and leak no styles.
6. WHEN the Element is unmounted, THE Element SHALL stop audio, video, and speech.
7. THE Host SHALL keep its rails and settings synchronized from its authoritative session services and the Element's lifecycle events.
8. THE Host SHALL NOT treat sanitized answer events as authoritative state.
9. THE integration SHALL preserve recorded narration playback, word highlighting and word-tap seeking where timing data exists, as well as Host music ducking, media-action audio coordination, volume and text-size settings, and scene sound effects.
10. THE integration SHALL make audio ownership and cleanup explicit so that the Host and the Element do not play the same clip twice.
11. THE Host SHALL own session finalization, badge eligibility and awards navigation, including guest and out-of-age cases.
12. THE Host SHALL perform session finalization, badge eligibility and awards navigation once per completed session.

### Requirement 7: Acceptance and migration safety (Requirement 7)

**User Story:** As a release owner, I want evidence that existing stories behave equivalently before replacing the Blazor scene surface.

#### Acceptance Criteria

1. THE Acceptance_Suite SHALL replay representative narrative, choice, roll, special, image/video/audio, 3D, pause/resume, exit, and terminal paths through the old and embedded players.
2. WHERE a Host checkpoint operation is implemented, THE Acceptance_Suite SHALL test Back.
3. THE Acceptance_Suite SHALL verify session ID, scene ID, branch destination, roll outcome, completion state, player attribution, and no duplicate submission for matched paths.
4. THE Acceptance_Suite SHALL verify keyboard and focus behavior, reduced motion, media fallback, audio cleanup, no style leakage, and no independent network calls from the Element.
5. THE integration SHALL launch behind a Host-controlled flag, with a reversible fallback to the existing Blazor scene surface until the Compatibility_Matrix and signed-in acceptance pass.
6. THE project SHALL keep source tests, hosted deployment health, and signed-in story acceptance as separate gates.
7. THE Acceptance_Suite SHALL cover character assignments and AI turns, choice compass and index attribution, narration timing and seek, Host audio settings, finalization and awards, empty-session recovery, and navigation confirmation.
8. THE Acceptance_Suite SHALL record Rewind as unavailable in the current Host unless checkpoint support is added.
