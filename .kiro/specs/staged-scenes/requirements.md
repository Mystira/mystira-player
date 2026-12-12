# Requirements Document
## Introduction
This spec defines the Player and Host runtime contract for staged scenes: shots, timing, layers, hotspots and audio that start life in Stage Lab and reach a child only through a published Story. It answers the HOLD that Kiro's Player-boundary review placed on Player integration (workspace trace `trace-2026-12-02-stage-story-embedding-architecture.md`) and task 5 of the Story embedding design (`STAGE_LAB_STORY_EMBEDDING.md`). It is the Player-owned part of Baton `e84702e5`. It is a DRAFT for review by Jurie. Nothing in it is implemented, verified or accepted by being written, and no task in `tasks.md` starts until Jurie approves it. It changes no source, test, schema, content or config file.

It defines what a `Step` may carry for a staged scene, how each upstream contract version maps to it, and what the Player does with content it cannot play. It does not define how Story stores a stage, how Admin compiles an approved Story revision into a playable Scenario, or how a release is published. Those belong to the Story, Admin and App owners and are referenced, not specified. `media.video_audio` and `stop_sound_effects` stay proposals, as decided in the [Player audio](../player-audio/requirements.md) spec (O1 and O5).

### Sources and status labels
- Player `dev` at `e370490722ffa161bb1058ee3170c03404099e6c` (PR #70), read on 2026-12-02.
- `mystira-workspace` `origin/dev` at `75f40a4a6cfb108b821f5010fe709d3e23950da1`, read only with `git show`: ADR-0097, `apps/story-generator/docs/specs/STAGE_LAB_STORY_EMBEDDING.md`, `packages/contracts/dotnet/Mystira.Contracts/Validation/stage-composition-v1.schema.json`, and the trace `.agents/traces/trace-2026-12-02-stage-story-embedding-architecture.md`.
- `mystira-stage-lab` `origin/main` at `1509a00c8c8a8747122bc7d3ba3f8089ea2e7c60`, read only: `src/types.ts` and `docs/package-contract/README.md`.
- Each requirement title carries a label. **Recommendation** means this draft proposes the behaviour. **Open decision** means a named owner must decide first (see `design.md`), and the criteria use WHERE clauses until then. **PROPOSAL** marks a new `Step` field or Element interface that does not exist on `dev`. No requirement below is a current fact; verified current behaviour is listed in `design.md`.

## Glossary
- **Player**: The Mystira Player renderer, as the `<mystira-player>` custom element, the React export and the standalone app.
- **Host**: The application that embeds the Player and supplies the `Engine`. For published Mystira content this is the App host (Spec 5 profile); a third-party Host follows Spec 6.
- **Step**: The value an `Engine` returns (`src/engine/types.ts`): one node to render, with no graph, no other child's versions and no check answers.
- **Staged_Scene**: A Step node whose picture is composed from a background, separately placed pieces and cast, and optionally a sequence of Shots, rather than a single image or video.
- **Shot**: One authored camera view of a Staged_Scene with its own picture, pieces, cast and tap targets. Stage Lab `Shot` is the authoring source; a Step Shot is its presentation-only projection.
- **Cut**: The change from one Shot to the next. Nothing is interpolated across a Cut.
- **Timeline**: Stage Lab's per-shot keyframe tracks, markers and audio cues (`Shot.timeline`).
- **Layer**: A separately drawn picture piece placed over the background (`StageLayer` in `src/schema/node-base.ts`).
- **Cast_Slot**: One of the Player's three fixed character positions, `left`, `center`, `right`.
- **Hotspot**: A tap target on the picture (`hotspots` interaction spot with a `Region`).
- **Release**: An immutable published Scenario version that a Host session is pinned to. Defined by Admin and App owners, not here.
- **Projection**: The Host's conversion of a pinned Release plus session state into a Step. Owned by the Host.
- **Capability**: A named, versioned presentation feature the Player can render, such as `stage.shots@1`. The negotiation mechanism is shared with Spec 6.
- **Unsupported_State**: The Player's typed, recoverable "this scene cannot be shown" view: it names the scene, does not skip it, does not advance the session and tells the Host (Spec 5 requirement 5.5, Spec 6 requirement 1.4).

## Requirements

### Requirement 1: The Player consumes only a presentation-safe Step (Recommendation)
**User Story:** As a guardian, I want the Player to receive only what a child may see, so that authoring data and answers never reach the browser.
#### Acceptance Criteria
1. THE Player SHALL render staged content only from a Step returned by the Host's `Engine`, and SHALL NOT read a Stage Lab `Stage`, a timed scene ZIP, a `StageCompositionV1` subdocument or a private Story 2.1 draft.
2. THE Host SHALL remove authoring geometry (room size, 3D positions, rotations, footprints, cameras, landmarks, estimated flags, edit counters) and authoring IDs that are not also Step IDs before a Step reaches the Player.
3. THE Step SHALL carry no check answer, no correct ID outside the existing practice `local` block, no branch rule, no score and no child profile data, as `docs/tech-spec.md` section 5 already requires.
4. THE Player SHALL validate every Step it receives from any `Engine`, including a Host-supplied one, against the same node schema `LocalEngine` uses, before rendering it.
5. IF a Step fails validation, THEN THE Player SHALL show the Unsupported_State or the error view, SHALL NOT render the partial node, and SHALL NOT submit an answer.

### Requirement 2: Version mapping (Recommendation)
**User Story:** As a Host developer, I want to know which upstream version reaches the Player and which never does, so that I project the right thing.
#### Acceptance Criteria
1. THE contract SHALL keep these versions independent: Stage Lab `Stage.schemaVersion` 2, the timed package manifest `mystira-timed-scene` version 1, `StageCompositionV1` (`composition_schema_version: 1`), Story `schema_version` "2.1", the Admin playable Scenario and Release versions, and the Step presentation contract version.
2. THE Player SHALL accept only the Step presentation contract. It SHALL treat no upstream version number as a Step version, and SHALL treat Stage Lab `Stage.version` and Story revision numbers as having no meaning at runtime.
3. THE Step presentation contract SHALL be versioned by Capability (`<name>@<major>`). A change that a Player of the previous major version would misrender SHALL take a new major version.
4. WHERE the Host projects a Release for the Player, THE Host SHALL produce a Step that uses only Capabilities the Player reports as supported (requirement 3).
5. THE `LocalEngine` SHALL remain a demo and fixture path for Story 2.1 YAML only. It SHALL NOT read Stage Lab or `StageCompositionV1` data, and `media.stage3d` SHALL stay "accepted and ignored" in the Player's schema mirror until the user asks for a mirror sync. A scene with `stage3d` and no image or video SHALL stay `unsupported` in `LocalEngine`, as on `dev`.

### Requirement 3: Capability negotiation and unsupported content (Recommendation; the interface is a PROPOSAL shared with Spec 6)
**User Story:** As a child, I want a scene the Player cannot show to stop safely and visibly, so that I am never shown something broken or skipped past part of a story.
#### Acceptance Criteria
1. THE Element SHALL expose the list of presentation Capabilities it supports, with their major versions, as a read-only value the Host can read before it projects. Implemented as the frozen `capabilities` property (on the element and its class) and the `mp-ready` detail, both from `PLAYER_CAPABILITIES` (S4: the list shape is decided; see `docs/element-host.md`).
2. WHERE a Step declares the Capabilities it requires (PROPOSAL `requires` list, Open decision S4), IF any required Capability is unknown or of an unsupported major version, THEN THE Player SHALL show the Unsupported_State, SHALL notify the Host with the scene ID and the missing Capability names, and SHALL NOT advance the session.
3. THE Player SHALL ignore an optional presentation field it does not know only when the Step does not list it as required, and SHALL then render the scene as it would without that field.
4. IF a staged scene has neither a usable picture nor a Capability the Player supports, THEN THE Player SHALL show the Unsupported_State rather than an empty stage.
5. THE Unsupported_State SHALL keep the scene title and text visible, SHALL offer the Host's exit path when `exitAllowed` is set, SHALL meet WCAG 2.2 AA, and SHALL start no audio.
6. THE Player SHALL never reinterpret an unsupported scene as `continue`, never drop the interaction and show the scene as narrative, and never guess a fallback the contract does not name.

### Requirement 4: Shots and cuts (Recommendation; the field is a PROPOSAL, timing is Open decision S1)
**User Story:** As a Story author, I want my shots to appear in order with the right picture, pieces and characters, so that the scene looks as I staged it.
#### Acceptance Criteria
1. WHERE a Step node carries Shots (Capability `stage.shots@1`), THE Player SHALL show them in array order, one at a time, starting with the first.
2. EACH Step Shot SHALL carry its own picture (`imageUrl` and `alt`), and MAY carry its own Layers, Cast_Slot assignments and overlays. A field a Shot omits SHALL fall back to the node's own value of that field, never to the previous Shot's.
3. AT a Cut, THE Player SHALL replace the whole picture, Layers and cast at once, with no interpolation of position, camera or tap targets, matching Stage Lab's cut rule.
4. WHERE a Step does not require `stage.clock@1` (S1 was decided on 2026-12-04: timed cuts exist only under that Capability, as specified in the [shot-clock spec](../shot-clock/requirements.md)), THE Player SHALL change Shot only when the displayed line changes (by the child, or by a recorded clip ending as narration does on `dev`), or with an explicit Next shot control, and SHALL NOT change Shot on a timer.
5. THE Player SHALL keep at most one interaction per node. Hotspots and choices SHALL apply only on the node's last Shot, and the Player SHALL NOT accept an answer before that Shot is shown.
6. WHEN the child goes Back or the session resumes, THE Player SHALL show the first Shot of the node again, and SHALL NOT require the Host to remember a Shot index.
7. UNDER reduced motion, THE Player SHALL make every Cut an instant change, with no transition.

### Requirement 5: Timelines and keyframes (Recommendation; Open decision S2)
**User Story:** As a child, I want staged movement either to work properly or not to appear at all, so that I am not shown half an animation.
#### Acceptance Criteria
1. THE first Step contract SHALL NOT carry Stage Lab keyframe tracks, interpolation modes, markers or shot durations.
2. WHERE a Shot has a Timeline upstream, THE Host SHALL project that Shot's opening state (`t = 0`) and SHALL record in its own projection report that the motion was not carried.
3. WHERE Open decision S2 later approves a motion Capability, THE Player SHALL honour reduced motion by showing each Shot's opening state only, and SHALL NOT start motion before a user gesture.
4. THE Player SHALL make no claim of frame-accurate synchronisation between motion, narration and video.

### Requirement 6: Layers (Recommendation)
**User Story:** As a Story author, I want separately drawn pieces to sit where I placed them, in the right order, so that the picture reads correctly.
#### Acceptance Criteria
1. THE Player SHALL draw a staged picture in this order, back to front: the background picture, then Layers in their array order, then Cast_Slot characters, then overlays, then Hotspots. Answer feedback is not part of the picture: it sits directly under the stage, in the scene's one answer live region, at every size (S9, Player #75).
2. THE Host SHALL emit Layers in paint order, because Stage Lab has no normative z-order, and SHALL NOT emit a Layer for an element already painted into the Shot's picture (Stage Lab `paintedElementIds`).
3. THE Player SHALL place each Layer by its `left`, `bottom`, `width` and optional `height`, as percentages of the stage, as it does on `dev`.
4. IF a Layer image fails to load, THEN THE Player SHALL leave that Layer out, keep the rest of the picture, and keep its tap target and text usable.
5. A Layer that carries meaning (a hazard, an object the child must find) SHALL carry non-empty `alt` text. A purely decorative Layer SHALL carry `alt: ""`.
6. THE Step SHALL carry no `parentId`, 3D position or attachment; the Host SHALL resolve attached props into placed Layers.

### Requirement 7: Cast slots and poses (Recommendation)
**User Story:** As a child, I want each character to appear in a clear place and pose, so that I can tell who is who.
#### Acceptance Criteria
1. THE Step SHALL place at most three characters, each in a distinct Cast_Slot, as the node validator on `dev` already enforces.
2. THE Host SHALL map a Stage Lab `ShotCast` (`characterId`, `slot`, `pose`) to a Step character with a resolved image URL for that pose.
3. IF a pose has no approved art, THEN THE Host SHALL send the character's base art, and THE Player SHALL show it without an error.
4. WHERE a scene stages more than three characters, THE Host SHALL show the scene as a pre-rendered picture with the extra characters painted in, or report it as unsupported. THE Player SHALL NOT choose which characters to drop.

### Requirement 8: Hotspots (Recommendation)
**User Story:** As a child, I want to tap the thing I see, so that the place I tap matches the picture.
#### Acceptance Criteria
1. THE Host SHALL map a Stage Lab tap bound `[x, y, width, height]` to a Step `Region` `{ shape: 'rect', x, y, w, h }`, in fractions of the same Shot picture the child sees.
2. A Hotspot SHALL exist in a Step only as a spot of a `hotspots` interaction, with a stable spot ID and a child-facing label. Which spot is right, and where each leads, SHALL stay in the Engine. Story's scene objects with `geometry.bounds` plus a branch `object_id` remain the authored source.
3. THE Player SHALL keep its responsive rules: full-size targets around their authored centres when they fit without overlap, otherwise the visible list of choices, as `layoutHotspots` does on `dev`.
4. THE Step SHALL carry no timed Hotspot, no Hotspot keyframe and no Hotspot that moves between Shots.
5. IF a Hotspot region falls outside `[0, 1]` or has zero size, THEN THE Player SHALL reject the Step under requirement 1.5. It SHALL NOT clip or move the region.
6. IF the picture a Hotspot region belongs to is not the one on screen (it failed to load, or a fallback picture replaced it), THEN THE Player SHALL offer the Hotspots as the visible labelled choice list and SHALL NOT draw any tap target over the replacement picture. On `dev` a failed picture keeps its tap targets over the fallback (design P13), so this is a change.

### Requirement 9: Audio channels and timing (Recommendation; follows the Player audio spec)
**User Story:** As a child, I want one voice at a time and sound that matches the scene, so that I can follow it.
#### Acceptance Criteria
1. THE Host SHALL map Stage Lab `narration` cues to Step line or task clips (`audioUrl`), `music` cues to the Host-owned music layer, and `effect` cues to Host-owned scene effects. The Step SHALL carry no music or effect cue for the Player to play.
2. THE Player SHALL play a line or task clip from its start, at its native gain, to its end. THE first Step contract SHALL carry no `start`, `sourceIn`, `sourceOut`, `gain` or `loop` for a clip.
3. WHERE an upstream narration cue is trimmed, offset, gained or looped, THE Host SHALL send a rendered clip that already has that effect, or send the line without a clip. The Player SHALL NOT approximate the cue.
4. THE Player SHALL apply the Player audio spec unchanged to staged scenes: one foreground source at a time, the gesture gate, failed and blocked clip rules, and no line narration over an unclassified video.
5. THE Player SHALL use word timings only when they are marked verified for the exact clip, as `docs/element-host.md` already states.
6. `media.video_audio` and `stop_sound_effects` SHALL remain proposals, and no requirement here depends on them.

### Requirement 10: Media URLs (Recommendation; Open decision S5)
**User Story:** As a Host operator, I want the Player to load only media I approved, so that nothing unreviewed or local reaches a child.
#### Acceptance Criteria
1. THE Host SHALL resolve every Step media reference (picture, Layer, cast art, clip, video, poster) to an approved media URL before projection. THE Player SHALL NOT resolve a bundled path, a Stage Lab asset ID or a Story draft reference.
2. THE Player SHALL reject, under requirement 1.5, a Step media URL that is a `data:` or `blob:` URL, or that is not `https:` or relative to the page (PROPOSAL validator change, Open decision S5).
3. THE Host SHALL keep each URL valid for at least the life of the Step that carries it. A URL that expires sooner follows the failed-media rules of the Player audio spec, with no retry and no refresh by the Player.
4. THE Player SHALL make no media request beyond the URLs in the current Step and its `prefetch` list.

### Requirement 11: Release pinning and takedown (Recommendation; Open decision S6)
**User Story:** As a guardian, I want withdrawn content to stop being shown, so that a child never sees something that was taken down.
#### Acceptance Criteria
1. THE Host SHALL pin each session to one Release and project every Step of that session from it.
2. THE Player SHALL keep no Step, node or media beyond the mounted session, so a remount or `resumeSession` always asks the Host.
3. WHEN the Host returns an `EngineError` of kind `notFound` for the session (the signal for a withdrawn Release until Open decision S6 says otherwise), THE Player SHALL stop all audio, speech and video, replace the scene with the error view, and render no cached node. On `dev` a failed `respond` keeps the current scene on screen with an alert (design P12), so this is a change.
4. WHERE Open decision S6 settles a takedown signal during a session, THE Player SHALL apply it at the next Engine response at the latest.

### Requirement 12: Acceptance (Recommendation)
**User Story:** As the Player owner, I want staged playback proved by tests and a real device, so that a contract on paper is not mistaken for working playback.
#### Acceptance Criteria
1. THE Player SHALL have component and Playwright tests, with axe, for: one Shot, several Shots, a failed Layer, a failed picture under Hotspots, unknown required Capability, a malformed Step, more than three characters, a Hotspot outside `[0, 1]`, and a rejected media URL.
2. THE acceptance fixture SHALL be synthetic and invented, with no copied Player art in the Stage Lab or workspace sense and no real child data.
3. THE project SHALL treat this spec, the Player tests and a headless check as evidence for the Player only. Published-to-Player playback SHALL need a signed-in Host session on a Release and a real-device observation.

### Requirement 13: Feedback, assessment and score presentation (Recommendation; new Step fields are a PROPOSAL; reviews workspace drafts #5666 and #5667)
**User Story:** As a child, I want to hear who is answering me and to learn the right answer before I move on, so that a wrong try still teaches me something.
#### Acceptance Criteria
1. THE Host SHALL keep every answer key, branch target, retry rule and score rule. In a Host-backed session, a Step SHALL carry no `interaction.local` block in any mode, and the Player SHALL submit every try to the Engine.
2. WHERE a task, a check question, a hotspot reveal or a feedback item names a speaker (PROPOSAL `speakerId`), THE `speakerId` SHALL match an entry in `node.speakers`, and THE Player SHALL reject the Step under requirement 1.5 when it does not.
3. WHEN the Host answers a practice try, THE Host SHALL return the same node `id` with a new `version` and the PROPOSAL `node.feedback` `{ outcome: 'wrong' | 'correct', answerId, lines }`, where `answerId` is the option, spot, or (for sequence and inspect) omitted answer the child just submitted, and `lines` holds one to four `{ speakerId, text, audioUrl? }` items in speaking order. On `wrong` the interaction stays answerable; on `correct` the interaction SHALL be `continue`. THE Player SHALL show the lines in the speaker box in place of the prompt and speak them in order through the foreground arbiter: each line's clip when it has one, otherwise browser speech in that speaker's voice. It SHALL show the prompt again after the last `wrong` line. A hint is sent as feedback; there is no separate hint field.
4. THE Player SHALL show and speak only the feedback the Host selected. It SHALL NOT pick a line from a list, count wrong tries to choose a line, or fall back to a generic line when the Host sent one.
5. WHEN a second check try is wrong, THE Host SHALL return a separate `scene` node holding the approved teaching line in `lines` and a `continue` interaction, and SHALL NOT advance past it until the child presses Next. THE Player SHALL render it as any narrated scene. No check extension is added.
6. THE check node SHALL carry the approved short question in `question` (with `audioUrl` when recorded). THE Player SHALL show it as the prompt and play its clip under the same gesture and foreground rules as a task clip. THE Player SHALL never show a scene description as a question.
7. THE result node SHALL carry exactly one score-selected line or sequence in `lines`, and SHALL NOT carry the other variants or the bucket rule. `correctFirstTry` and `total` are the child's own count, already shown to the child, and MAY be public. The Host MAY omit both (PROPOSAL: both optional together), and THE Player SHALL then show no count.
8. IN a Step, `lines` SHALL always be present. `lines: []` SHALL mean no dialogue box and no dialogue-line narration. THE Player SHALL NOT derive a line or a Narrator line from `description` or any other implicit source. Speech the Step supplies explicitly through `task`, `question` and `feedback.lines` is still shown and spoken (13.3, 13.6).
9. THE Step SHALL carry no scene-start sound cue. Scene effects, including a smoke alarm at scene start, SHALL be played by the Host: started on the Player's `mp-node-enter` for that node (never before the node is shown) and only after a user gesture, and stopped on the next node, mute, unmount and session end. A cue authored with `suppress_narrator_line` SHALL reach the Player as `lines: []`.
10. Replay: WHILE `node.feedback` is shown, Replay line SHALL replay the whole feedback sequence from its first line; otherwise it SHALL replay the current `lines` entry as today. Replay never submits an answer.
11. Resume: `resumeSession` SHALL return the Step last returned, including any `feedback` and the teaching scene, with the same `version`. THE Player SHALL show it and speak it again only through the gesture gate, and SHALL NOT replay feedback for an older `version`.
12. Unsupported capability: a Step that carries `feedback` SHALL list `feedback.lines@1`, and a Step that carries any `speakerId` on `task`, `question` or a feedback line SHALL list `speakers.bound@1`, in `presentation.requires` (requirement 3.2). A Player without them SHALL show the Unsupported_State, submit nothing and tell the Host. THE Host SHALL send neither field to a Player that does not report the Capability.
13. Recorded scene clips, absent lines and `suppress_narrator_line` (S8, **locked 2026-12-02**: Story, Admin/Host and Player each accepted all four points with option A on the joint thread, workspace #5666 comments 7354193452, 7359991243 and 7359005427). Locking the contract does not publish anything: the nine scene-specific silence rulings, question copy, classified renditions and rights, and required-field loss checks remain separate gates.
    1. A Step has no standalone scene-audio field. A recorded speech clip SHALL reach the Player only as the `audioUrl` of a `lines` entry, the `task`, the `question` or a feedback line, with any `speakerId` it names resolving under 13.2. An unknown `media` key, such as a scene `audio`, is dropped when the Step is parsed and is never played. A video's own sound stays under the Player audio spec's video rules (9.4), unchanged.
    2. Authored `lines: []` is intended silence, even when `media.audio` names a recorded clip. THE Host SHALL NOT project or publish a scene whose recorded clip has unclassified speech: speech moves to explicit speaker-bound `lines[]` with their own audio, and a verified non-speech effect moves to `sound_cues[]`, played by the Host under 13.9.
    3. Absent authored `lines` is unspecified intent, not silence. THE Host SHALL NOT publish such a scene, and SHALL NOT turn `description` or a legacy clip into speech. A Step without `lines` fails validation (13.8).
    4. `suppress_narrator_line` (option A): optional, `true` only beside authored `lines: []`, never a way to discard authored lines. It never reaches the Player, which needs no field because `lines: []` already means silence.
