# Requirements Document

## Introduction

Spec 6 makes the same player useful in applications outside Mystira. It is a reusable-product gate after the renderer and embedding contracts exist, separate from Kiroween scope and Spec 5's Blazor migration. The player presents engine-supplied scenes and interactions; a host owns its participants, content, session authority, transport, media rights and surrounding application.

Representative scenarios to validate:

| Scenario | Needed capability |
|---|---|
| Museum or escape-room team station | Shared scene, hotspots/clues, turn or group decision, intermittent connection and kiosk reset |
| Live training or tabletop exercise | Roles, video/audio briefing, timed choice or vote, facilitator-controlled reveal and debrief |
| Collaborative story or tabletop game | Character seats, branching dialogue, dice/roll outcome, host-owned inventory and journal |
| Interactive film or watch party | Synchronized media scene, accessible choice window, quorum/deadline and late-join recovery |

The examples are design fixtures, not a promise that all four products ship with this spec.

## Glossary

- **Player**: The shared scene renderer and action surface, delivered as the `mystira-player` element and a React component.
- **Package**: The published distribution of the Player, its schemas, examples and documentation.
- **Host**: The third-party application that embeds the Player and owns its participants, content, session authority, transport, media rights and surrounding application.
- **Host_Engine**: The Host's implementation of the `Engine` contract. It is the authority for content selection, role permissions, turn order, vote tally, deadlines, branching, persistence and synchronization.
- **Engine**: The versioned contract through which the Player requests and submits steps.
- **Step**: A validated runtime state supplied by the Host_Engine for the Player to render.
- **Node**: The versioned runtime scene schema carried inside a Step.
- **Element**: The `mystira-player` custom element.
- **Extension**: A Host-provided, versioned, capability-gated interaction (action extension) or scene-stage addition.
- **Participant**: A seat in a shared session, identified by a Host-issued participant context.
- **Host_Time**: The time source owned by the Host and used for synchronized media and deadlines.

## Requirements

### Requirement 1: Portable host contract (R1)

**User Story:** As a third-party host developer, I want a documented, versioned engine contract that does not depend on Mystira services, so that I can embed the Player in my own application.

#### Acceptance Criteria

1. THE Package SHALL expose a documented, versioned `Engine` and `Step` contract usable from plain HTML, React and a non-React Host without Mystira Identity, Mystira services or Mystira story YAML. (R1.1)
2. THE Player SHALL accept validated runtime nodes from a Host adapter, with Mystira YAML remaining an optional authored input for `LocalEngine` and not a requirement on third-party content. (R1.2)
3. THE Player SHALL allow the Host to provide an authorized engine, theme, locale, media resolver and permitted presentation extensions without modification of Player internals. (R1.3)
4. IF the Player receives an unknown node, interaction or extension, THEN THE Player SHALL negotiate optional capabilities and return a typed recoverable result instead of reinterpreting it as `continue`. (R1.4)
5. THE Package SHALL include version compatibility rules, an integration guide, example adapters and a minimal plain-HTML sample. (R1.5)
6. WHERE a Host needs an interaction beyond the built-in set, THE Package SHALL support a versioned, capability-gated action Extension with a validated data descriptor and a typed answer, and SHALL not allow authored content to inject executable code. (R1.6)

### Requirement 2: Multiplayer session model (R2)

**User Story:** As a third-party host developer, I want the engine contract to represent shared sessions, so that several participants can use one scene under my own rules.

#### Acceptance Criteria

1. THE Engine contract SHALL represent Participant seats and roles, active turn, shared scene and version, allowed actions and completion state without requiring a Mystira profile ID. (R2.1)
2. THE Host_Engine SHALL decide whether a scene is solo, turn-taking, facilitator-driven or group-vote, and SHALL resolve votes, quorum, deadlines, ties, AI participants and branch selection, and THE Player SHALL not infer those rules from visible content. (R2.2)
3. THE Player SHALL distinguish a Participant who can act from one who is waiting or observing, and SHALL show a clear, accessible waiting and result state. (R2.3)
4. WHEN another Participant acts, a facilitator advances, or a deadline expires, THE Host SHALL be able to push or request a new authoritative Step, and THE Player SHALL not replace a newer Step with an out-of-order update. (R2.4)
5. WHEN a reconnect, remount or late join occurs, THE Player SHALL restore from the Host the same shared scene and that Participant's allowed actions, without replaying a submitted answer. (R2.5)

### Requirement 3: Safe action protocol (R3)

**User Story:** As a third-party host developer, I want a safe action protocol, so that retries, conflicts and reconnects never double-submit or lose an action.

#### Acceptance Criteria

1. THE Player SHALL send with each action an idempotency key, session version, node ID, action and Host-issued Participant context, and THE Host SHALL validate permissions and action legality. (R3.1)
2. WHEN the Host_Engine receives a stale or conflicting action, THE Host_Engine SHALL return the current authoritative Step and a recoverable status, and THE Player SHALL discard stale local pending state and present the current scene. (R3.2)
3. THE protocol SHALL separate a private Participant answer from the public aggregate or resolved outcome, and THE Player SHALL not expose a private answer to other seats through Player events or Steps. (R3.3)
4. THE protocol SHALL represent pending, accepted, rejected and resolved states explicitly, so that double taps, retries and reconnects do not double-submit or silently lose an action. (R3.4)

### Requirement 4: Multimedia and extensibility (R4)

**User Story:** As a third-party host developer, I want accessible media rendering and bounded extensions, so that I can present rich scenes while keeping authority over rights and timing.

#### Acceptance Criteria

1. THE Player SHALL render the supported scene media and interaction capabilities from validated descriptors, with captions or transcripts, text alternatives, reduced motion and keyboard operation. (R4.1)
2. THE Host SHALL own protected-media authorization and URL resolution, and THE Player SHALL stop owned audio and video on scene change and unmount and SHALL avoid duplicate playback when the Host owns a channel. (R4.2)
3. WHERE a Host scene-stage Extension is used, THE Player SHALL bound it to the stage, give it presentation data only, and withhold engine authority, account tokens and unrestricted script execution from authored content. (R4.3)
4. WHEN a synchronized media or deadline scenario runs, THE Player SHALL use Host_Time and authoritative scene state, and client timers SHALL only display remaining time and SHALL not decide the outcome. (R4.4)

### Requirement 5: Embedding, privacy and operational quality (R5)

**User Story:** As a third-party host developer, I want a clear embedding, privacy and release boundary, so that I can adopt the Player without assuming rights or behavior it does not provide.

#### Acceptance Criteria

1. THE Element SHALL leave host URL and history, authentication, Participant directory, inventory, journal, analytics and session persistence to the Host, and SHALL make no independent API request in embedded mode. (R5.1)
2. THE Element SHALL emit events as lifecycle signals only, with no answer values, private votes, profile IDs or access tokens, and THE Host SHALL read its own authoritative state for telemetry and surrounding UI. (R5.2)
3. THE integration SHALL define mount and unmount cleanup, reconnect behavior, focus return, localization, responsive sizing and error and retry states. (R5.3)
4. THE Package SHALL include an explicit license, content and branding boundary so that adopters can use the code without assuming rights to Mystira story assets or marks. (R5.4)
5. THE release gate SHALL exercise at least two unrelated Host samples, including one non-React Host, and a multi-client session with turn, vote, disconnect and reconnect, and conflicting actions. (R5.5)
