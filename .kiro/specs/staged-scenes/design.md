# Design Document: Staged scenes runtime contract
## Overview
Stage Lab authors a room, cameras, shots, keyframe tracks, tap bounds and audio cues. Story will own the authored stage inside a Story 2.1 draft (ADR-0097). Admin will compile an approved revision into a playable Scenario and publish a Release. The App host will project a pinned Release and the session into a `Step`. This document defines the last hop only: what that `Step` may carry for a staged scene, and what the Player does with it. Every earlier hop stays with its owner.

The first contract is deliberately small. It carries what the Player already renders well and what Stage Lab already freezes at a cut: a picture per shot, placed pieces, three cast slots, rectangular tap targets, and whole recorded clips. It does not carry keyframe motion, cue timing or 3D geometry. Those reach a child only as a pre-rendered picture or clip, or they wait for a later Capability.

## Verified current behaviour
### Player `dev` at e370490
| # | Fact | Source |
|---|---|---|
| P1 | A node's `media` has `imageUrl`, `alt`, `video` (`url`, `posterUrl`, `onEnd`, `skippable`) and `layers`. A `StageLayer` has `id`, `imageUrl`, `alt`, `left`, `bottom`, `width` (percent, 0 to 100), optional `height` and `overlay`. | `src/schema/node-base.ts` lines 8 to 12 |
| P2 | Characters have `position` `left`, `center` or `right`, an optional `pose`, and optional `reactions`. The validator rejects more than three characters and a repeated slot. | `src/schema/node-base.ts` line 13; `src/schema/node.ts` `addNodeInvariants` |
| P3 | A `Region` is `rect` (`x`, `y`, `w`, `h`) or `circle` (`x`, `y`, `r`), each value in `[0, 1]`. Nothing checks `x + w <= 1`, `y + h <= 1` or a non-zero size. | `src/schema/node-base.ts` lines 2 to 5 |
| P4 | Node objects are not `.strict()`, so an unknown node field is dropped silently by Zod. Interactions are strict. | `src/schema/node.ts`, `src/schema/interactions.ts` |
| P5 | Only `LocalEngine` (through `createNodeValidator`) and `BlazorInteropEngine` (its own `StepSchema`) validate Steps. A Step from a Host-supplied `Engine` reaches `Player.tsx` without validation. | `src/engine/local/compiler.ts` line 60; `src/engine/legacy/BlazorInteropEngine.ts` line 9; `src/player/Player.tsx` (`setStep(next)`) |
| P6 | The Compiler throws `EngineError('unsupported')` for a `roll` or `special` scene and for a scene with `media.stage3d` and no image or video. The Player schema mirror describes `stage3d` as "Engine field. Accepted and ignored by the player." | `src/engine/local/compiler.ts` lines 13 to 14; `schema/story-schema-2.1.json` |
| P7 | Story scene `objects[].geometry.bounds` `[x, y, w, h]` plus a branch `object_id` compile to a `hotspots` spot with a `rect` region. | `src/engine/local/compiler.ts` lines 96 to 105 |
| P8 | The Player renders the picture (letterboxed, `object-fit: contain`), then Layers in array order, then up to three characters, overlays and hotspots. The task prompt and all answer feedback sit under the stage, the feedback in one live region (#74, #75). Hotspots use `layoutHotspots` (64, 48 or 44 px minimum by age) or fall back to a list. | `src/player/Player.tsx` render; `src/player/hotspotLayout.ts` |
| P9 | Line and task clips play whole, through `NarrationPlayer` and the `ForegroundArbiter`, behind a gesture gate. There is no clip offset, trim, gain or loop. The Host owns music (`music="host"`). The embedded Player plays no scene effect. | `src/player/Player.tsx`; `src/voice/*`; Player audio spec requirement 1.5 |
| P10 | The Player makes no media request of its own beyond the Step's URLs, keeps no state outside `mp:` `sessionStorage` keys, and stops all media on unmount. No URL scheme is checked. | `docs/tech-spec.md` section 12, "Guarantees to hosts"; `src/schema/node-base.ts` |
| P11 | `Step.prefetch` exists in the type and the Blazor schema; nothing in the Player reads it yet. | `src/engine/types.ts` line 13 |
| P12 | A failed `startSession` or `resumeSession` shows the error view with no scene. A failed `respond` (other than `conflict` with a current Step) keeps the current scene on screen with an alert; every answer path has already stopped media. | `src/player/Player.tsx` (start effect, `answer`) |
| P13 | When the scene picture fails, the Player shows its "✦" fallback, but `tapHotspotsOnPicture` does not check `imageFailed`, so the tap targets stay drawn over the fallback. | `src/player/Player.tsx` (`imageFailed`, `tapHotspotsOnPicture`) |

### Stage Lab `main` at 1509a00 (prototype contract, read only)
| # | Fact | Source |
|---|---|---|
| L1 | `Stage.schemaVersion` is 2. `Stage.version` counts edits. The ZIP `manifest.json` is `mystira-timed-scene` version 1. IDs are authoring IDs, "not global Story or Player identifiers". | `docs/package-contract/README.md`, "Versions and IDs" |
| L2 | `shots[]` order is playback order. A shot names a camera, element and character overrides, `cast` (`characterId`, `slot` `left`/`center`/`right`, `pose`), `dialogue`, `task` and `tapBounds`. Nothing interpolates across a cut. | `src/types.ts` `Shot`; README "Shots, cuts and time" |
| L3 | A timeline has a duration up to 600 s, element tracks (`position`, `rotation`, `visible`) and character tracks (`floorPosition`, `facing`, `floatHeight`, `visible`, `pose`), with `linear`, `ease` or `hold` keyframes, plus markers and cues. | `src/types.ts` `Timeline`, `TimelineTrack` |
| L4 | `renderMode` `background` or `separate`; camera `paintedElementIds`; `parentId`. "The Stage has no normative z-order or complete Player layer stack." | README "Layers and hotspots" |
| L5 | `tapBounds` maps an element ID to `[x, y, width, height]` fractions of the approved camera picture, per shot. No timed hotspots, branching or answers. | README "Layers and hotspots" |
| L6 | Audio cues carry `category` (`narration`, `music`, `effect`), shot-local `start`, `sourceIn`, `sourceOut`, `gain` 0 to 2, `loop` (music only) and optional `markerId`. No ducking, fades or sync promise. | `src/types.ts` `AudioCue`; README "Audio and media" |
| L7 | Images may be bundled paths or data URLs, with no source, licence, creator or digest. "Consumers must establish asset provenance and rights independently." | README "References, provenance and unsupported data" |
| L8 | The README lists the Player decisions still needed: a runtime timeline and cut scheduler, audio policy, three fixed cast slots, piece layering, responsive bounds, and timed hotspot semantics. | README "Decisions required before Story or Player integration", item 2 |

### Workspace `dev` at 75f40a4 (read only)
| # | Fact | Source |
|---|---|---|
| W1 | `StageCompositionV1` holds `room`, `elements`, `characters` and one `camera`. It is "Private Story draft non-media Stage Lab composition. No shots, media, cues or Player state." | `stage-composition-v1.schema.json` |
| W2 | Story 2.1, Stage v2 and StageCompositionV1 evolve independently; Stage v2 version is provenance only. "The private-to-Player projection remains separate and must remove authoring geometry/private answers unless explicitly supported by the target Player contract." | ADR-0097, "Consequences" and "Review and acceptance" |
| W3 | Target flow: an approved exact Story revision becomes a linked Admin Draft; explicit Publish; "a later authorized host projects an immutable published release and current session into a presentation-safe `Step`; Player never receives raw Stage, answer keys or child-private data." | `STAGE_LAB_STORY_EMBEDDING.md`, current and target flow |
| W4 | Task 5 asks this contract to define supported node conversions or explicit fallback, scene-object-plus-branch hotspot mapping, Host music versus Player line and task audio, verified word timing and media URL lifetime. | `STAGE_LAB_STORY_EMBEDDING.md`, ordered tasks, row 5 |
| W5 | Media custody (ingest, digest, rights, immutable versions, approved URLs) is a separate Story and Admin slice; "unknown/local-only references never become public URLs by textual substitution." | `STAGE_LAB_STORY_EMBEDDING.md`, "Managed media custody" |

## Ownership
```mermaid
flowchart LR
  SL[Stage Lab<br/>Stage v2, timed ZIP v1] -->|owner: Stage Lab| ST[Story draft 2.1<br/>+ StageCompositionV1]
  ST -->|owner: Story + Admin| AD[Admin playable Scenario<br/>Release]
  AD -->|owner: App host| PR[Projection<br/>pinned Release + session]
  PR -->|this contract| STEP[Step]
  STEP --> P[Player]
```
This spec owns only the `Step` box and the Player. The Host owns the projection and its report of what it could not carry. Story, Admin and the App own everything to the left.

## Version map
| Contract | Version field | Owner | Reaches the Player? |
|---|---|---|---|
| Stage Lab scene | `Stage.schemaVersion: 2` (`Stage.version` counts edits) | Stage Lab | Never |
| Stage Lab timed package | `manifest.json` `format: "mystira-timed-scene"`, `version: 1` | Stage Lab | Never |
| Story private stage | `composition_schema_version: 1` (`StageCompositionV1`) | Story | Never |
| Story document | `schema_version: "2.1"` | Story | Only as demo YAML through `LocalEngine` (P6). `stage3d` is ignored when the scene also has an image or video; a scene with only `stage3d` is `unsupported`. |
| Playable Scenario and Release | Owner-defined | Admin, App | Never directly; only through the Host projection |
| Step presentation | Capabilities `<name>@<major>` (PROPOSAL) | Player | Yes |

No upstream number is copied into a Step. The Host decides, from the Release it pinned, which Capabilities a Step needs, and the Player decides whether it can render them.

## Capabilities (PROPOSAL)
| Capability | Meaning | Status |
|---|---|---|
| `stage.picture@1` | One background picture per node (`media.imageUrl`, `alt`). | On `dev` today, unnamed |
| `stage.layers@1` | `media.layers` as in P1, painted in array order. | On `dev` today, unnamed |
| `stage.cast@1` | Up to three characters in distinct slots, pose resolved to art by the Host. | On `dev` today, unnamed |
| `stage.hotspots@1` | `hotspots` interaction with `rect` and `circle` regions and the responsive list fallback. | On `dev` today, unnamed |
| `stage.shots@1` | `media.shots`: ordered still shots with cuts, line-bound or child-advanced. | New, this spec |
| `feedback.lines@1` | Host-selected `node.feedback` after a try (requirement 13.3). | New, this spec |
| `speakers.bound@1` | `speakerId` on `task`, `question` and feedback lines (requirement 13.2). | New, this spec |
| `audio.clips@1` | Whole line and task clips with optional verified word timings. | On `dev` today, unnamed |
| `stage.motion@1` | Projected 2D motion within a shot. | Not offered; Open decision S2 |
| `audio.cues@1` | Clip offsets, trims, gain, loops and effect cues. | Not offered; effects and music stay with the Host |
| `stage.3d@1` | A live 3D renderer. | Not offered; Spec 5 requirement 5 gates a Host renderer |

A Host reads the Element's supported list and sends only Steps the Player can render. When a Step lists a required Capability the Player does not support, the Player shows the Unsupported_State (requirement 3.2). This is the same mechanism Spec 6 proposes for interaction and stage extensions, and its final shape is decided with Spec 6 (Open decision S4).

## Proposed Step additions (PROPOSAL)
```ts
// Additions only; every existing node field keeps its meaning.
type StepPresentation = {
  /** Capabilities this Step needs. Absent: only the Capabilities on `dev` today. */
  requires?: Array<`${string}@${number}`>;
};

type StepShot = {
  id: string;                      // stable within the node; not a Stage Lab ID unless the Host keeps it
  imageUrl: string;                // approved URL of the shot's picture
  alt: string;
  layers?: StageLayer[];           // paint order; omitted means the node's layers
  characters?: NodeCharacter[];    // at most 3, distinct slots; omitted means the node's characters
  overlays?: Overlay[];            // omitted means the node's overlays
  /** Line-bound advance (Open decision S1): the shot shows from this line index. */
  fromLine?: number;
};

// On the node: media.shots?: StepShot[]  (requires 'stage.shots@1')
// On the Step: presentation?: StepPresentation
```
- A node with `media.shots` keeps `media.imageUrl` as its poster and fallback picture, so a failed shot picture still leaves something to show. This is a runtime fallback only. A Player without `stage.shots@1` gets the Unsupported_State (requirement 3.2), so a Host that must serve such a Player projects a single-picture Step without shots instead. The poster may be a different camera view, so tap regions never move onto it: whenever the picture a region belongs to is replaced, the hotspots become the labelled choice list (requirement 8.6).
- `fromLine` must increase strictly across shots and be less than the number of lines. Without `fromLine`, shots after the first advance by an explicit Next shot control.
- The interaction, including any hotspots, belongs to the last shot (requirement 4.5).

## Field mapping matrix
"Host" is the projection owner. "Owner" means the Story, Admin or App owner named in the workspace design.

| Upstream (Stage Lab or Story) | Step field | Player behaviour | Status |
|---|---|---|---|
| `Stage.schemaVersion`, `Stage.version`, manifest version, `composition_schema_version` | none | ignored; never seen | Never carried |
| Room, element `position`, `rotation`, `footprint`, `height`, `fixed`, `color`, `estimated`, `surface`; character `x`, `z`, `facing`, `heightRatio`, `baseHeight`, `floatHeight`, `hatHeight`; cameras; landmarks | none | none | Never carried (authoring geometry, W2) |
| Camera approved picture for a shot | `media.shots[].imageUrl`, `alt`; or `media.imageUrl` for one shot | shown as the picture | Supported (`stage.picture@1`, `stage.shots@1`) |
| Candidate picture, `backgroundStatus: candidate` or `none` | none | none | Never carried; an unapproved picture is not published |
| `renderMode: separate` element with approved `imageUrl` | `layers[]` entry, in paint order | placed by percent | Supported (`stage.layers@1`) |
| `renderMode: background`, or element in `paintedElementIds` | none | none | Never carried as a Layer |
| `parentId` attachment | resolved into the Layer's placement | none | Host resolves |
| `ShotCast` `characterId`, `slot`, `pose` | `characters[]` `id`, `position`, `pose`, resolved `imageUrl` | three slots | Supported (`stage.cast@1`) |
| Pose with no approved art | base art | shown | Fallback, requirement 7.3 |
| More than three cast | none | none | Host pre-renders or reports unsupported, requirement 7.4 |
| `shots[]` order | `media.shots[]` order | one at a time, cut | Supported (`stage.shots@1`) |
| Shot `dialogue`, `task` | node `lines`, `task` (Story owns the authored text) | as today | Owner reconciles; the Player reads only the Step |
| `timeline.duration`, tracks, keyframes, interpolation, markers | none | opening state only | Not carried; Host reports, requirement 5.2 |
| `tapBounds[elementId]` | `hotspots` spot `region: { shape: 'rect', x, y, w, h }` on the last shot | responsive targets or list | Supported (`stage.hotspots@1`) |
| Branch and answer logic | none in the Step beyond practice `local` | Engine decides | Never carried |
| `narration` cue, whole clip, gain 1, no loop | line or task `audioUrl` | foreground arbiter | Supported (`audio.clips@1`) |
| `narration` cue with offset, trim, gain or loop | rendered clip, or line without clip | as above | Host renders or drops, requirement 9.3 |
| `music` cue | none (Host music layer) | none | Host-owned |
| `effect` cue | none (Host scene effects) | none | Host-owned (Player audio spec 1.5) |
| Word timing | `wordTimings` marked verified for the exact clip | highlight | Supported as on `dev` |
| Stage Lab audio asset ID, bundled path, data URL | none | none | Host resolves approved URL or rejects (W5) |
| Story `media.stage3d` | none | the scene's image or video; with neither, `EngineError('unsupported')` | Ignored beside an image or video, unsupported alone (P6) |
| `media.video_audio`, `stop_sound_effects` | none | none | Proposals only |

## Unsupported content
```mermaid
flowchart TD
  R[Step from Engine] --> V{Valid against node schema?}
  V -- no --> E[Unsupported_State, Host told, no advance]
  V -- yes --> C{Every required Capability supported?}
  C -- no --> E
  C -- yes --> M{Media URLs allowed?}
  M -- no --> E
  M -- yes --> S[Render]
  S --> F{Asset fails at runtime?}
  F -- picture --> FP[node fallback picture or the existing picture fallback; hotspots become the choice list]
  F -- layer --> FL[omit that layer]
  F -- clip or video --> FA[Player audio spec failure rules]
```
- Validation happens at the Player boundary for every `Engine`, closing the gap in P5. The Unsupported_State is the one Spec 5 and Spec 6 already require; this spec adds no second error view.
- "Unsupported" is a property of a Step, decided before rendering. Runtime asset failures are not unsupported content; they follow the fallbacks above and the Player audio spec, and the scene stays playable.
- The Host is told through the existing `onError` path (`EngineError` kind `unsupported`) until Spec 6 settles a dedicated event (Open decision S4).

## Feedback, assessment and score: review of workspace #5666 and #5667
Reviewed 2026-12-02: Story draft #5666 at `adc8d7fe` (proposed `delivery_version: 1` authoring fields) and the Admin to Host draft #5667 at `ff2e2c4e` (feedback contract and synthetic Step fixture). The three Steps in `fire-door-admin-host-step.proposed.json` (`check-1:1`, `check-1:second-wrong-feedback`, `result:1`) each pass `createNodeValidator(['choices','hotspots','sequence','inspect'])` on `dev` at `2368f5d`. None of them contains `answerKey`, `branchTargets`, `scoreBuckets`, `correctId` or `delivery_directives`.

How `dev` renders them today:
| Step | Behaviour on `dev` | Change needed |
|---|---|---|
| `check` with `question`, `lines: []`, choices, `attempt: 1`, `scored: true` | Shows the question as the prompt, the choices, "That's my answer" and "Only the first try counts". Narrates nothing. A `question.audioUrl` would be ignored (no prompt replay for checks). | Play `question.audioUrl` (requirement 13.6). |
| Second-wrong teaching as a `scene` with one line and `continue` | Shows the line in the speaker box under the speaker's name, narrates it after a gesture (clip, else speech), and Next submits `continue`. | None. Accepted as the shape. |
| `result` with one line, `correctFirstTry: 2`, `total: 3` | Shows and narrates the line, and the panel "2 of 3 correct on the first try". Offers Play again in the standalone app; `continue` is not offered on a result. | None for the Step. The Host should not expect a `continue` answer from a result. |

Field decisions (PROPOSAL Step additions, version-gated by Capability once S4 is settled):
| Story #5666 field | Host decision (#5667) | Step field | Player |
|---|---|---|---|
| `task.speaker` | Resolve to a displayed speaker | `task.speakerId` | Voice and attribution of the task; prompt position unchanged |
| `objects[].reveal.{text,speaker,audio}`, `practice.outcomes[id].on_correct` | Host judges the try and selects the reveal | `node.feedback: { outcome: 'correct', answerId, lines }` with `interaction: continue`; no spot `reveal` in a Host Step | Speaks the reveal, then Next; today a reveal has no audio, so right-answer reveals are silent (desktop review, zoe_s2_04) |
| `practice.hint`, `practice.on_wrong[]`, `practice.outcomes[id].on_wrong` (text or `lines`) | Host tracks tries and selects one item | `node.feedback: { outcome: 'wrong', answerId, lines: [{ speakerId, text, audioUrl? }] }` on the same node, `version` bumped, interaction unchanged | Speaker box, in order, through the arbiter, then the prompt again (13.3) |
| `assessment.second_try_wrong` | Host returns the teaching Step | separate `scene` node, `lines`, `continue` | As today (13.5) |
| missing short question | Story must add an approved field | `check.question` | Prompt and clip (13.6) |
| `result_feedback.by_first_try_correct` | Host counts first-try correct and selects one bucket | `result.lines` (one line or sequence) | As today (13.7) |
| `lines: []` versus absent `lines` | Explicit silence versus editorial review | `lines` always present | `[]` is silent (13.8) |
| `sound_cues[]` | Host plays at scene entry | none | none (13.9) |
| `delivery_version`, `metadata.delivery_directives` | Release provenance; reject leftovers | none | never seen |

### Decided Step shape v1 (answer to #5667: amended)
The Player-owned fixture is [`fixtures/feedback-steps.v1.proposed.json`](fixtures/feedback-steps.v1.proposed.json). It has seven Steps. Since Player #73 (`d8bbf5b`), `checkStep` parses every one with `node.feedback`, `task.speakerId`, `question.speakerId` and `presentation.requires`, and rejects a Step whose required Capability the Player lacks (13.12). Its Steps equal the Host projection at #5667 `e6d6078a4` by parsed JSON.
| Case | Decision | Shape |
|---|---|---|
| Second wrong check try | **Accepted** | Separate `scene`, new node id, approved line in `lines` with `speakerId`, `interaction: { type: 'continue', label?: 'Next' }`. The Host advances only on that `continue`. |
| Answer-specific practice feedback and ordered two-speaker lines | **Amended**; #5667 left it open | Same node id, new `version`, `feedback: { outcome: 'wrong', answerId, lines: [1..4 { speakerId, text, audioUrl? }] }`, interaction unchanged. |
| Right practice try and object reveal | **Amended** | Same node id, new `version`, `feedback: { outcome: 'correct', answerId, lines }`, `interaction: { type: 'continue' }`. No spot `reveal` and no `interaction.local` in a Host Step. |
| Task, question, reveal and hint speakers | **Amended** | `task.speakerId`, `question.speakerId` and feedback `lines[].speakerId`, each resolving to `node.speakers`. Reveals and hints travel as feedback lines, so they need no field of their own. |
| Score-dependent result dialogue | **Accepted** | One selected line or sequence in `result.lines`. `correctFirstTry` and `total` stay public, as the child's own count; PROPOSAL: both optional together. |
| `lines: []` | **Accepted** | Always present; `[]` is silent, even beside an authored `media.audio` clip. A Step has no scene-audio field (13.13). |
| Scene-start effects | **Accepted, timing added** | No Step field. The Host starts the effect on `mp-node-enter`, only after a gesture, and stops it on the next node, mute, unmount and session end. `suppress_narrator_line` arrives as `lines: []`. |
| Replay and resume | **Added** | Replay plays the whole feedback sequence while it is shown. `resumeSession` returns the last Step with the same `version`, and it is spoken again only after a gesture. |
| Unsupported capability | **Added** | `presentation.requires` lists `feedback.lines@1` and `speakers.bound@1` whenever those fields are present. A Player without them shows the Unsupported_State and submits nothing. |

Fixture changes for #5667: add `question.speakerId` and `presentation.requires` to `check-1:1`; add the three practice Steps (answerable, wrong with two speakers, correct with `continue`); add the silent start-cue scene; keep the teaching and result Steps as they are.

`LocalEngine` (the demo and fixture path) must give the same presentation from the same Story fields (task 3a.2). Story's authoring slice merged in workspace #5666 (`28619fa5`); that merge does not make the real Fire Door YAML playable. Known divergence until 3a.2: today `lines: []` and absent `lines` both become a Narrator line made from `description`, and a check question is taken from `description`. S8 is locked (13.13), so 3a.2 is unblocked as its own slice.

## Alternatives considered
| Question | Options | Choice and why |
|---|---|---|
| Who turns 3D staging into 2D? | Player renders Stage v2 with Three; Host projects to pictures, layers and rects | Host projection. The Player stays small (140 kB element budget), never sees authoring geometry (W2), and Stage Lab already exports approved per-shot pictures and tap bounds in picture space (L5). |
| How do shots advance? | Shot duration timer; marker-bound; line-bound; child Next | Line-bound or child Next until S1 is decided. A timer conflicts with "no timers" in the product principles and with the gesture-gated audio rules; lines already carry the scene's pace. |
| Keyframe motion | Carry tracks now; carry nothing; carry projected 2D tracks later | Carry nothing in v1 and show the opening state. Partial motion would misrepresent the scene; a later `stage.motion@1` can add it with reduced-motion rules. |
| Cue timing | Player schedules cues on an `AudioContext` clock; Host renders clips | Host renders. The Player's one-voice, gesture and failure rules apply to whole clips today; a scheduler would duplicate Stage Lab's preview engine and its unsolved mixing policy (L6). |
| Unknown fields | Strict rejection of every unknown key; strip silently; declared `requires` | Declared `requires`. Strict rejection breaks old Players on harmless additions; silent stripping (P4) hides missing meaning. |

## Open decisions
| ID | Decision | Owner | Until decided |
|---|---|---|---|
| S1 | How shots advance: line-bound `fromLine`, child Next, marker-bound, or timed. **Decided 2026-12-04:** Jurie approved optional, child-started, pausable cuts between non-interactive shots, with no answer deadline or lost progress, only under `stage.clock@1` ([shot-clock spec](../shot-clock/requirements.md)); Story accepted. | Jurie with Story owner | Without `stage.clock@1`: line-bound or child Next only; never timed |
| S2 | Whether a `stage.motion@1` Capability exists, and whether motion is projected by the Host or rendered by the Player. | Jurie, Stage Lab and Host owners | No motion; opening state only |
| S3 | Whether effect and music cues ever move to the Player (`music="self"` is Player audio O4). | Host owner | Host-owned |
| S4 | Shape of the Capability list and `requires`, and the unsupported event. Shared with Spec 6. **Partly decided (2026-12-04):** the list is the frozen `capabilities` property and `mp-ready` detail, from `PLAYER_CAPABILITIES`; `presentation.requires` is as shipped in #73. **Still open:** the unsupported notification with the scene ID and missing names (requirement 3.2), and its shape for Spec 6. | Player owner with Spec 6 | Unsupported notification: `EngineError('unsupported')` through `onError`, which reaches a Host as `mp-error` `{ kind: 'unsupported', retryable: false }` with no scene ID or names |
| S5 | Allowed media URL schemes and minimum URL lifetime. | App host and Admin media owners | `https:` or page-relative only; lifetime at least the Step |
| S6 | How a takedown reaches a running session. | Admin and App owners | Next Engine response returns an error |
| S7 | Whether `circle` regions are allowed in staged scenes (Stage Lab emits rectangles only). | Player owner | Allowed, as on `dev` |
| S8 | `lines: []` beside a recorded clip, absent `lines`, unclassified clip speech, and `suppress_narrator_line`. Ruling in 13.13: `[]` is silent; an unclassified clip blocks publication; absent `lines` cannot publish; option A for `suppress_narrator_line`. **Locked 2026-12-02** on the joint thread (workspace #5666): Story accepted (`fd19cefe`), Player accepted (comment 7359005427, #71 `bcc738a`), Admin/Host accepted all four points with option A (comment 7359991243, #5667 `e6d6078a4`). | Story, Admin/Host and Player owners | — (task 3a.2 brings `LocalEngine` in line) |
| S9 | **Decided** (Player #75, merged `eff0065`): all answer feedback, wrong and right, sits under the picture in one live region at every size; the on-picture plate (#67) is gone. | Jurie with Yolandi | — |
| S10 | Whether the standalone demo, which has no Host, should play scene-start effects such as the smoke alarm (Player audio O4). | Jurie | No effect in the standalone demo |

## Relationship to other specs
- **Player audio** (`.kiro/specs/player-audio`): authoritative for every audio rule here. This spec only maps Stage Lab cue categories onto its sources.
- **Legacy story compatibility** (Spec 5): its Compatibility_Matrix and Unsupported_Result cover legacy Blazor scenes; staged scenes add rows, not a second matrix. Its 3D renderer gate stays.
- **Third-party scenarios** (Spec 6): owns capability negotiation and the stage extension; S4 is decided there.
- **Workspace Baton `e84702e5`**: this is the Player-owned spec. Story import and approval, Admin compilation, media custody and Release pinning are specified by their owners.

## Correctness properties
- **Property 1: The node schema has no place for private data.** For any Step the validator accepts, the validated node holds no authoring geometry, authoring version or check answer. This is a Player-side check only: the validator drops unknown fields (P4), so it cannot show that a Host never sent them. That guarantee is tested at the Host projection boundary by its owner, on the raw response. *Validates 1.3, 2.2; requirement 1.2 is the Host's.*
- **Property 2: Unknown required capability never advances.** For any Step whose `requires` contains an unsupported Capability, the Player renders the Unsupported_State and submits no Answer. *Validates 3.2, 3.6.*
- **Property 3: Shot fields fall back to the node, never to the previous shot.** For any shot sequence, the rendered layers, cast and overlays of shot *n* equal shot *n*'s own value or the node's. *Validates 4.2.*
- **Property 4: Answers only on the last shot.** For any shot sequence, no answer is accepted before the last shot is shown. *Validates 4.5.*
- **Property 5: Hotspots lie inside the picture.** Every accepted `rect` satisfies `w > 0`, `h > 0`, `x >= 0`, `y >= 0`, `x + w <= 1` and `y + h <= 1`. Every accepted `circle` satisfies `r > 0`, `x - r >= 0`, `x + r <= 1`, `y - r >= 0` and `y + r <= 1`. *Validates 8.5.*
- **Property 6: Tap targets sit only over their own picture.** For any shot sequence and any set of failed pictures, a tap target is drawn only while the picture its region belongs to is on screen; otherwise the hotspots are the choice list. *Validates 8.6.*

## Testing strategy
- Property tests (fast-check) for the Step validator and shot fallback: Properties 1 to 5.
- Component tests with mocked media for the shot sequence, cuts under reduced motion, a failed Layer, a failed shot picture (hotspots become the choice list), Back and resume.
- Playwright with axe for the Unsupported_State, a staged scene with three shots and hotspots, and the list fallback on a phone size.
- Fixtures are synthetic, built from invented names and generated images, with no copied Player art and no real child data.
- None of these proves published-to-Player playback; that needs a signed-in Host session on a Release and a real device.
