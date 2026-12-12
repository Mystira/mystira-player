# Requirements Document

## Introduction

This supporting spec defines what the Mystira Player does for the embedded "Read to Me" pilot (Baton 940cae5e). It is Player-side only. Product rules (catalogue marker, approval workflow, alignment generation, voice rights, age eligibility, telemetry) live in `mystira-workspace`: the PRD `apps/app/docs/prd/features/read-to-me-story-narration.md` and the technical spec `apps/app/docs/architecture/read-to-me-technical-spec.md`, merged in workspace PR #5515 at c3c317ef0. They are not copied here. The Player consumes approved timing and renders it.

### Current state (Player `dev` at 9304b8f)

- `src/engine/local/compiler.ts` maps `lines`, or `description` as one narrator line with `media.audio`, to node lines. It drops a scene's `narration_timestamps` and `media.timestamps`.
- `src/schema/story-yaml.ts` already accepts both timing sources (`{word, startMs, endMs}` plus optional `charStart` and `charEnd`). `Line.wordTimings` and `Narration.wordTimings` exist in `src/schema/node-base.ts`.
- `src/player/ReadalongText.tsx` (Player PR #41) highlights the active word from a Step line's `wordTimings` while a recorded clip plays. It uses whole-word in-order matching (`wordsFromLineTimings`) and a clip-fit check (`timingFitsClip`: last word ends no more than 100 ms after the clip duration and not before half of it). The clock comes from `timeupdate` and `onplay`, about every 250 ms. There is no tap-to-seek and no pause or resume control. Pause clears the highlight.
- Gap in `src/player/Player.tsx` `playLines`: when a line has no `audioUrl`, or its clip errors or `play()` rejects, the Player falls back to browser `speechSynthesis`. The utterance's `onend` calls `advanceLine`, which on the last line submits `continue` when the scene has `autoAdvance`. A scene can therefore advance with no recorded audio. The Read to Me rule is that a silent or failed-audio scene waits for the child.
- Host side: workspace `apps/app/src/Mystira.App.PWA/Services/LegacySceneAdapter.cs` (PR #5535 at 94fb0adaf) returns an unsupported `MediaBehavior` for any scene with `AudioUrl`, `Media.Audio`, `NarrationTimestamps` or `Media.Timestamps`. Timed or narrated scenes therefore fall back to the classic Blazor renderer. That adapter belongs to Baton 9cca1e9d (Spec 5 host integration), not to this spec.
- Spec 5 (`.kiro/specs/legacy-story-compatibility`) already requires preserving narration word timings, highlight and word-tap seek (requirement 2.9, requirement 6, tasks 2.2 and 6.4). This spec defines the Player-side contract those items depend on and does not restate them.
- Audio granularity is an open decision in #5515: A is one clip per scene with one timing list, B is per-line clips and timings. This spec implements A only.
- The repository has no property-testing library installed today.

Nothing in this spec is implemented, verified or accepted by being written.

## Glossary

- **Player**: The Mystira Player renderer, as the `<mystira-player>` custom element, the React export, and the standalone app.
- **Element**: The `<mystira-player>` custom element.
- **Host**: The application that embeds the Element and supplies the Engine, media URLs and theme.
- **Compiler**: The LocalEngine function in `src/engine/local/compiler.ts` that turns a scene into a node.
- **Host_Adapter**: Any Host-side code that produces Steps without the Compiler. Baton 9cca1e9d owns the Blazor one.
- **Timing_Item**: An object `{ word, startMs, endMs }`, in milliseconds relative to the start of the clip.
- **Timing_Source**: A scene's `narration_timestamps` or `media.timestamps`.
- **Scene_Clip**: The audio at `media.audio` that narrates a scene that has no authored `lines`.
- **Compiled_Line**: A node line with `speakerId`, `text`, optional `audioUrl` and optional `wordTimings`.
- **Valid_Timing**: A Timing_Item list where each word matches the displayed text as a whole word in order, times are non-decreasing across items, and `endMs` is greater than `startMs` for every item.
- **Narration_Controller**: The Player unit that owns one audio element per line and its play, pause, resume, seek and stop operations.
- **Active_Word**: The Timing_Item whose range contains the audio element's `currentTime`.
- **Narration_State**: One of `started`, `paused`, `resumed`, `ended`, `stopped`, `failed`.
- **Silent_Mode**: Any condition where no recorded clip plays for the current line: no `audioUrl`, a failed clip, mute, or narration off.
- **Competing_Surface**: A Player-owned audio source that must not overlap narration: language comparison replay, word tools, held explanation audio, task replay.
- **Answer**: A value the Player submits to the Engine through `respond`.
- **Approved_Timing**: Timing the Host asserts is approved for the same audio version. The Player does not verify approval.

## Requirements

### Requirement 1: Timing compilation

**User Story:** As a content team member, I want approved scene timing carried into the Step, so that the Player can highlight words in the scene recording.

#### Acceptance Criteria

1. WHEN a scene has no authored `lines`, has `media.audio`, and has a Timing_Source, THE Compiler SHALL set `wordTimings` on the single narrator Compiled_Line that plays the Scene_Clip.
2. WHEN a scene has both `narration_timestamps` and `media.timestamps`, THE Compiler SHALL use `narration_timestamps` as the preferred source.
3. IF a scene has both Timing_Sources and their Timing_Item lists differ, THEN THE Compiler SHALL emit no `wordTimings` for the line.
4. WHEN a scene has authored `lines`, THE Compiler SHALL emit no scene-level timing on any of those lines.
5. IF a Timing_Item list is not Valid_Timing for the displayed line text, THEN THE Compiler SHALL drop `wordTimings` for that line only and keep the line and its audio.
6. THE Compiler SHALL accept trailing punctuation in the displayed text after a matched word.
7. IF the displayed line text still contains an unresolved character placeholder such as `[c:character]`, THEN THE Compiler SHALL treat the timing as a mismatch and drop `wordTimings` for that line.
8. THE Compiler SHALL not require `charStart` or `charEnd` and SHALL not add a field to the Story YAML schema.
9. WHEN a Host_Adapter produces a Step, THE Host_Adapter SHALL apply the same rules as acceptance criteria 1 to 7 before it sets `wordTimings`.

### Requirement 2: Approval boundary

**User Story:** As a maintainer of a public renderer, I want the Player to leave approval to the Host, so that the Player holds no product or approval rules.

#### Acceptance Criteria

1. THE Player SHALL treat timing as Approved_Timing supplied by the Host and SHALL make no approval or catalogue-completeness decision.
2. WHEN a line is rendered, THE Player SHALL re-validate its `wordTimings` against the displayed text and the playing clip.
3. IF re-validation fails, THEN THE Player SHALL show no highlight for that line.
4. THE LocalEngine SHALL treat timing in demo content as Host-asserted demo data.

### Requirement 3: Clock and highlight

**User Story:** As a child following along, I want the highlighted word to match the voice, so that I can see which word is being read.

#### Acceptance Criteria

1. WHILE a recorded clip plays, THE Player SHALL read `currentTime` from the playing audio element on each animation frame to select the Active_Word.
2. WHERE animation frames are unavailable, THE Player SHALL use `timeupdate` events to select the Active_Word.
3. THE Player SHALL select the Active_Word as a function of `currentTime` and the timing list only, with no free-running timer.
4. WHERE the clip-fit check (`timingFitsClip`) fails for the playing clip, THE Player SHALL show no highlight.
5. THE Player SHALL style the highlight with theme tokens through the shadow root and meet WCAG 2.2 AA contrast for highlighted text against its background.
6. WHILE `prefers-reduced-motion: reduce` applies, THE Player SHALL show the highlight without animation.
7. THE Player SHALL render the full line text whether or not a highlight is shown.
8. WHEN the current line changes, THE Player SHALL expose the line to screen readers once and SHALL not announce each highlighted word.

### Requirement 4: Tap-to-seek

**User Story:** As a child or helping adult, I want to tap a word to hear it again, so that I can replay a part I missed.

#### Acceptance Criteria

1. WHEN a timed word is activated, THE Player SHALL set the audio element's `currentTime` to that word's `startMs` converted to seconds.
2. WHEN a timed word is activated and the clip is paused, THE Player SHALL play the clip.
3. WHEN a timed word is activated, THE Player SHALL not submit an Answer and SHALL not change the line, scene or choice state.
4. THE Player SHALL present each line with valid timing as one tab stop.
5. WHILE focus is in a timed line, THE Player SHALL move focus between timed words on Left and Right arrow keys and SHALL seek on Enter or Space.
6. THE Player SHALL not make a word seekable when that word has no valid timing.
7. WHILE the Player is muted or the clip is unavailable, THE Player SHALL not seek.

### Requirement 5: Pause and resume

**User Story:** As a child, I want to pause the reading and carry on later, so that I can take my time.

#### Acceptance Criteria

1. WHILE recorded narration plays, THE Player SHALL show a visible Pause control.
2. WHEN Pause is activated, THE Narration_Controller SHALL keep the playback position and the Player SHALL clear the Active_Word highlight.
3. WHEN Resume is activated, THE Narration_Controller SHALL continue the same audio element from the kept position without creating a new audio element, restarting the line or starting speech.
4. WHEN Stop is activated or narration is turned off, THE Narration_Controller SHALL end playback and release the audio element.

### Requirement 6: Interruptions

**User Story:** As a child, I want narration to stop when something else speaks, so that voices do not overlap.

#### Acceptance Criteria

1. WHEN a Competing_Surface starts, THE Player SHALL stop narration.
2. WHEN the audio element fires `pause`, the Player did not initiate it, and the element has not ended, THE Narration_Controller SHALL treat it as Pause, offer Resume and not resume automatically.
3. WHEN the document `visibilityState` becomes `hidden`, THE Narration_Controller SHALL treat it as Pause, offer Resume and not resume automatically.
4. WHEN the Host calls `pauseNarration()`, THE Narration_Controller SHALL treat it as Pause.
5. WHEN the node changes, the Player mutes, or the Element unmounts, THE Narration_Controller SHALL stop playback and release the audio element.

### Requirement 7: Missing timing and silent Next

**User Story:** As a child, I want the story to wait for me when there is no sound, so that I am never rushed or stuck.

#### Acceptance Criteria

1. WHEN a clip has missing or invalid timing, THE Player SHALL play the clip with readable text, no highlight and no seek.
2. WHILE the Player is in Silent_Mode, THE Player SHALL show the text and a visible Next or choice action and SHALL wait without a timer.
3. WHEN a recorded clip reaches its `ended` event on the last line of a scene that has `autoAdvance` and a `continue` interaction, and narration is on, THE Player SHALL submit `continue` once.
4. WHEN browser speech finishes, THE Player SHALL not submit an Answer and SHALL not call `advanceLine` for auto-advance purposes.
5. THE Player SHALL refine player-core requirement 21 so that auto-advance depends only on a recorded clip reaching `ended` on the last line while narration is on; with narration off, navigation stays manual even when a line is replayed.
6. THE Player SHALL leave open whether browser speech fallback is offered in an embedded Read to Me Host; that decision belongs to the Host and Guardian review and this spec makes no choice.

### Requirement 8: Host media lifecycle

**User Story:** As a Host developer, I want a small, privacy-safe narration interface, so that my own speech and music can coordinate with the Player.

#### Acceptance Criteria

1. THE Player SHALL start recorded narration only after a user gesture.
2. THE Player SHALL play only the authorized, stable media URLs the Host supplies and SHALL make no other network request for narration.
3. IF a clip fails or is unauthorized, THEN THE Player SHALL enter the `failed` state, fall to Silent_Mode for that line and make no retry attempt.
4. IF `play()` rejects with `NotAllowedError`, THEN THE Player SHALL not enter the `failed` state, SHALL keep the text and the Next or choice action visible, and SHALL try playback again only when a user activates the Play control.
5. IF `play()` rejects because the Player itself paused, stopped or replaced the audio element, THEN THE Player SHALL report the requested `paused` or `stopped` state and not `failed`.
6. WHEN narration changes state, THE Element SHALL dispatch a bubbling, composed `mp-narration` event whose detail is `{ sessionId, nodeId, state }` with `state` as a Narration_State.
7. THE Element SHALL carry no text, URL or timing value in an `mp-narration` detail.
8. THE Element SHALL provide a `pauseNarration()` method for a Host to call when its own speech surface starts.
9. THE React export SHALL offer `pauseNarration` through an imperative handle and the state events through a callback.
10. WHERE `music="host"` is set, THE Host SHALL duck its music on `started` and `resumed` and restore it on `paused`, `ended`, `stopped` and `failed`.
11. WHEN the Element is mounted, unmounted and mounted again, THE Player SHALL leave no audio element playing from the earlier mount.

### Requirement 9: Acceptance levels

**User Story:** As a release owner, I want completion claims kept separate, so that a merged spec is not mistaken for a working pilot.

#### Acceptance Criteria

1. THE project SHALL treat level (a), spec complete, as this spec merged.
2. THE project SHALL treat level (b), Player implementation complete, as the tasks in `tasks.md` done with their tests passing.
3. THE project SHALL treat level (c), host integration, as Baton 9cca1e9d mapping approved audio and timing into Steps, no longer sending those scenes to classic Blazor, and wiring `pauseNarration` and `mp-narration`.
4. THE project SHALL treat level (d), signed-in pilot acceptance, as the PRD acceptance checks on an approved uploaded bundle in the target environment on desktop and mobile, owned outside this repository.
5. THE project SHALL not describe work at level (b) as level (c) or level (d).
