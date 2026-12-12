# Requirements Document

## Introduction

This spec adds a shot clock to the Player: a way for a staged scene to cut between its shots on time, and to tell the Host when timed cues fall due. Until now the Player has had no notion of time within a scene. Shots were to change only when the displayed line changed or the child pressed Next shot (staged-scenes requirement 4.4, Open decision S1), and a `Step` carries no cue timing at all (staged-scenes requirement 9).

The clock is for presentation only. It never puts the child under time pressure. It runs only across non-interactive shots, stops at any decision and waits there indefinitely, and the child can always pause it and replay what it showed. It follows the narration when a recorded clip governs the sequence, so pictures never run ahead of speech. The Host keeps owning effects and music; the clock tells it when a cue falls due and the Player plays nothing new.

**Status: reviewed requirements, with the amendments from the reviewed [design](./design.md) applied.** The product owner approved the S1 change on 2026-12-04: optional, child-started, pausable cuts between non-interactive shots, with no answer deadline or lost progress. Story accepted it as a contract direction (comment 7404030754). `stage.clock@1` stays unreported until it is implemented and its tests pass (requirement 1.5), so until then the Player keeps the line-bound and Next-shot behaviour of staged-scenes requirement 4.4 and nothing here changes what ships.

### Sources and status labels

- Player `dev` at `8b65da06587eab477d68d52065565d0d36ee9365` (PR #82), read on 2026-12-04: `src/player/Player.tsx`, `src/voice/NarrationPlayer.ts`, `src/voice/foregroundAudio.ts`, `src/element/mystira-player.tsx`, `src/schema/step.ts` (`stage.shots@1` is not yet a supported Capability).
- The Player specs [staged scenes](../staged-scenes/requirements.md) (requirements 3, 4, 5, 9, 11 and 13), [Player audio](../player-audio/requirements.md) and [Read to Me pilot](../read-to-me-pilot/requirements.md), whose highlight follows the clip's `currentTime` "with no free-running timer".
- Product owner rulings in this session, 2026-12-04, on what "no timers" means, what the first clock drives, its time source, and where this spec lives.
- Stage's proposed audio and video cue contract, `mystira-workspace` #5699 at `57357d5ad12ba8c102294a534ab636d07dcf09e3`, Story's decision on it (comment 7401639610) and the Player's playback-semantics reply (comment 7401724850).
- Each requirement title carries a label. **Recommendation** means this draft proposes the behaviour. **Open decision** means a named owner must decide first (see the list at the end), and the criteria use WHERE clauses until then. **PROPOSAL** marks a new `Step` field, Capability or Element interface that does not exist yet.

## Glossary

- **Player**, **Host**, **Step**, **Shot**, **Cut**, **Capability**, **Unsupported_State**: as in the staged-scenes spec.
- **Shot_Clock**: The Player's position in a Sequence, in milliseconds from the Sequence's start. It is a value the Player reads from its Time_Source, never a deadline.
- **Sequence**: The run of Shots in one node that the Shot_Clock may cut between, from the node's first Shot to its Decision_Point.
- **Decision_Point**: The node's last Shot, where the child answers its interaction or, for a node with no interaction, presses Next. Interactions apply only there (staged-scenes requirement 4.5). The Shot_Clock never passes it.
- **Cut_Time**: The Shot_Clock position at which a Sequence moves to its next Shot.
- **Cue**: A Host-owned sound effect or music event, projected by the Host as an opaque cue ID and a Shot_Clock position. The Player never receives its media.
- **Time_Source**: What the Shot_Clock reads. Either the Governing_Clip or the Silent_Clock.
- **Governing_Clip**: A recorded narration clip, played through the narration layer, whose playback position drives the Shot_Clock.
- **Silent_Clock**: The Time_Source of a Silent_Sequence. Its implementation is set by requirement 4.6 (C1).
- **Silent_Sequence**: A Sequence played without its Governing_Clip, because narration is off, the Player is muted, or the clip failed. In the first version every Sequence names a Governing_Clip, and a Silent_Sequence is a child-started mode of that same valid, clip-bound Step, never an authored clipless Step. A Sequence authored with no recorded clip is invalid until a separate Step shape and Story contract are agreed (design rule R3; asked for in the Story, Host and Stage reviews and confirmed by Story).
- **Time_Pressure**: Anything that makes the child act within a time: an answer deadline, an automatic submission, a countdown, lost progress, or information the child needs that disappears before they can revisit it.

## Requirements

### Requirement 1: Capability gate and default behaviour (S1 approved 2026-12-04; `stage.clock@1` PROPOSAL until implemented)
**User Story:** As the product owner, I want the shot clock to stay off until it is built and tested to this spec, so that nothing timed reaches a child by accident.
#### Acceptance Criteria
1. THE Player SHALL run the Shot_Clock only for a Step node that requires the Capability `stage.clock@1` (PROPOSAL) in `presentation.requires` and also carries Shots under `stage.shots@1`.
2. WHERE a Step does not require `stage.clock@1`, THE Player SHALL change Shot only as staged-scenes requirement 4.4 allows today: when the displayed line changes, or when the child presses Next shot.
3. IF a Step requires `stage.clock@1` and the Player does not support it, THEN THE Player SHALL show the Unsupported_State (staged-scenes requirement 3.2) and SHALL NOT fall back to untimed playback of that Step.
4. IF a Step requires `stage.clock@1` without `stage.shots@1`, THEN THE Player SHALL treat the Step as invalid (staged-scenes requirement 1.5).
5. THE Player SHALL NOT report `stage.clock@1` as supported until it is implemented to this spec and the tests of requirement 11 pass. The S1 change (accepted by Story and approved by the product owner on 2026-12-04) and the design review are already done; Host projection and Release gates stay with their owners.

### Requirement 2: No time pressure (Recommendation; product principle "No timers", as ruled on 2026-12-04)
**User Story:** As a child, I want to take as long as I like at every choice, so that the story never hurries me or takes anything away.
#### Acceptance Criteria
1. THE Shot_Clock SHALL NOT submit an Answer, including `continue`, and SHALL NOT advance past a Decision_Point.
2. WHEN a Sequence reaches its Decision_Point, THE Player SHALL stop advancing the Shot_Clock and SHALL wait at that Shot indefinitely until the child acts.
3. THE Player SHALL accept an answer only on the Decision_Point Shot, and only once that Shot is shown (staged-scenes requirement 4.5).
4. THE Player SHALL NOT show a countdown, a remaining-time bar or any other display of time left.
5. WHILE the Shot_Clock is paused or stopped, THE Player SHALL keep the current Shot and its text on screen with no time limit.
6. THE Player SHALL let the child see every Shot of a Sequence again with Replay (requirement 5), so that nothing the child needs disappears before they can revisit it.
7. THE Shot_Clock SHALL NOT change any session progress, and a Shot reached by the clock SHALL NOT count as an answer.

### Requirement 3: A recorded clip governs the time (Recommendation)
**User Story:** As a child, I want the pictures to change with the story as it is read to me, never ahead of the voice, so that what I see matches what I hear.
#### Acceptance Criteria
1. WHILE a Governing_Clip governs a Sequence, THE Shot_Clock SHALL be derived from that clip's playback position, and SHALL NOT come from a separate clock running alongside it.
2. WHILE the Governing_Clip is paused, buffering, stalled, blocked or failed, THE Shot_Clock SHALL NOT advance.
3. UNTIL the Sequence reaches its Decision_Point, THE Player SHALL show the Shot whose span contains the current Shot_Clock position, so that the Shot on screen is a function of the clip's position. A seek within the clip (for example a Read to Me word tap) SHALL move to the matching Shot, backwards as well as forwards. AFTER the Decision_Point is reached, a seek SHALL move the clip only, and Replay SHALL be the way back to earlier Shots.
4. THE Shot_Clock SHALL never show a Shot whose Cut_Time the Governing_Clip has not yet reached.
5. WHERE the Governing_Clip ends before the Sequence's last Cut_Time, THE Player SHALL hold the current Shot, offer Replay and Next shot, and SHALL NOT keep cutting on a parallel clock or hand over to the Silent_Clock (C2, decided in design).
6. IF the Governing_Clip is blocked (the browser refused to start it), THEN THE Player SHALL hold the current Shot and SHALL offer that clip's existing Play action, which starts the clip again under the gesture rules. WHEN the clip then plays, THE Shot_Clock SHALL follow it from its position.
7. IF the Governing_Clip fails, THEN THE Player SHALL follow the Player audio spec's failure rules for that clip (its line stays as silent text), SHALL hold the current Shot, SHALL keep Next shot available (requirement 4.7), and SHALL NOT offer the clip's Play action or any other control that requests the failed clip again.
8. WHERE the child may continue a Sequence whose Governing_Clip failed as a Silent_Sequence, THE Player SHALL offer that as a separate, explicit control with its own label, distinct from any clip Play action. Pressing it SHALL start the Silent_Clock from the current position under requirement 4, and SHALL NOT request the failed clip. The proposed English label is "Carry on without voice"; other locales come from their locale owners.
9. THE Player SHALL keep its one-foreground-source rule: the Shot_Clock SHALL NOT start, resume or restart a clip that the foreground arbiter refused.

### Requirement 4: Silent sequences start only on Play (Recommendation)
**User Story:** As a child with narration off, I want to start the pictures myself and stop them when I like, so that nothing moves until I ask.
#### Acceptance Criteria
1. WHERE a Sequence is a Silent_Sequence, THE Player SHALL show its first Shot and SHALL NOT advance until the child presses a Play control for that Sequence.
2. THE Player SHALL NOT start a Silent_Sequence because of any other gesture, including the gesture that unlocks audio, a tap on the picture, a key press or a click elsewhere on the page.
3. WHILE a Silent_Sequence runs, THE Player SHALL offer Pause; WHILE it is paused, THE Player SHALL offer Resume; and THE Player SHALL offer Replay whenever the Sequence has started.
4. BEFORE Play is pressed, THE Player SHALL keep offering the Next shot control of staged-scenes requirement 4.4, so the child can step through the Shots by hand instead.
5. WHEN the child turns narration on during a Silent_Sequence, THE Player SHALL NOT restart or jump the Sequence and SHALL NOT start the Governing_Clip mid-line: the Silent_Clock SHALL pause at its position, and the child chooses Play (silent, from that position) or Replay (from the start, with the clip). On a clocked node, turning narration on SHALL NOT auto-start lines (C3, decided in design).
6. THE Silent_Clock SHALL be an accumulator over a monotonic clock read on animation frames, with no `setTimeout` or `setInterval`; it SHALL pause when the document is hidden, and SHALL stop at the Decision_Point and emit `decision` (C1, decided in design). WHERE animation frames are unavailable, THE Player SHALL NOT offer Play and SHALL keep Next shot.
7. THE Player SHALL offer Next shot only while the Shot_Clock is not moving forward: before the run starts, and while it is held after the Governing_Clip ended early or failed. WHEN the child presses Next shot, THE run SHALL switch to manual stepping: the Shot_Clock SHALL emit no further events for that run, the child steps to the Decision_Point by hand, and Replay SHALL start a new run from position 0.

### Requirement 5: Pause, Resume, Replay and visibility (Recommendation)
**User Story:** As a child, I want to stop and start the pictures and see them again from the beginning, so that I can keep up.
#### Acceptance Criteria
1. WHILE the Shot_Clock runs, THE Player SHALL offer a Pause control, so that the moving presentation meets WCAG 2.2 Success Criterion 2.2.2 (Pause, Stop, Hide).
2. WHEN the child presses Pause, THE Player SHALL pause the Time_Source, and the Shot_Clock SHALL stop at its current position.
3. WHEN the child presses Resume, THE Player SHALL continue from the same position and the same Shot.
4. WHEN the child presses Replay, THE Player SHALL return to the Sequence's first Shot and position 0. WHERE narration is on, the Player is not muted and the Governing_Clip has not failed, Replay SHALL restart the clip through the foreground arbiter. OTHERWISE the new run SHALL start as a Silent_Sequence at position 0 and wait for Play, and Replay SHALL NOT request the clip; a failed clip is never requested again (requirement 3.7).
5. WHEN the document becomes hidden, THE Player SHALL pause the Shot_Clock. WHEN it becomes visible again, THE Player SHALL NOT resume by itself; the child resumes, as the narration layer does today.
6. WHEN the Host calls `pauseNarration()` (Element interface, as shipped) while a Governing_Clip governs the Sequence, the clip pauses, and so THE Shot_Clock SHALL pause with it. `pauseNarration()` SHALL keep its shipped behaviour and SHALL NOT be extended to pause, stop or start a Silent_Sequence.
7. WHEN the Player is muted, THE Sequence SHALL become a Silent_Sequence from that point and SHALL pause until the child presses Play; muting SHALL NOT make the clock run on without the narration.
8. THE Pause, Resume, Play and Replay controls SHALL be reachable by keyboard, SHALL carry visible text labels in the Player's locales, and SHALL meet WCAG 2.2 AA.
9. THE Element SHALL offer `pauseSequence()` (PROPOSAL): idempotent; it pauses whichever Time_Source is active, keeps the Shot on screen, emits `paused` once on a change, never starts or resumes anything, and does nothing before a run has started (C8, agreed with Host).
10. THE Element SHALL offer `stopSequence()` (PROPOSAL) for Host teardown and `notFound`: it stops the active Time_Source, emits `stopped` once and ends the run; the node then offers no sequence controls and no Replay, and another run needs a new valid Step. THE Element SHALL offer no Host method that plays or resumes a Sequence.

### Requirement 6: Back, resume and scene changes (Recommendation)
**User Story:** As a child, I want going back or coming back later to start the scene cleanly, so that I am never dropped into the middle of something.
#### Acceptance Criteria
1. WHEN the child goes Back to a node, or a session resumes on it, THE Player SHALL show the first Shot and position 0, stopped (staged-scenes requirement 4.6), and SHALL NOT require the Host to remember a Shot or a clock position.
2. A resumed Sequence SHALL start again only under requirement 3 (narration after the audio gesture) or requirement 4 (Play).
3. WHEN the node changes, THE Player SHALL stop the Shot_Clock and emit no further Cue events for the old node. IF the old run had started and not reached its Decision_Point, THEN THE Element SHALL emit `mp-clock` `stopped` for it before `mp-node-enter` for the new node. THE Element SHALL emit no clock event on unmount.
4. WHEN the Host returns `notFound` for the session, THE Player SHALL stop the Shot_Clock with all audio, speech and video (staged-scenes requirement 11.3).

### Requirement 7: Cue events to the Host (PROPOSAL Element event; Recommendation)
**User Story:** As a Host developer, I want to know when a timed cue falls due and when the presentation pauses or stops, so that my effects and music stay in step with the pictures.
#### Acceptance Criteria
1. WHEN the Shot_Clock moves forward by playback from `p0` to `p1` within one `clockEpoch`, THE Element SHALL dispatch a bubbling, composed `mp-cue` event (PROPOSAL) for every Cue not yet fired in the run with `p0 < atMs <= p1`, in Step order, whose detail is `{ sessionId, nodeId, stepVersion, runId, clockEpoch, cueId, atMs }`. Each `(runId, cueId)` SHALL fire at most once.
2. WHEN the Shot_Clock starts, pauses, resumes, reaches its Decision_Point, or stops, THE Element SHALL dispatch an `mp-clock` event (PROPOSAL) whose detail is `{ sessionId, nodeId, stepVersion, runId, clockEpoch, state, atMs }`, with `state` one of `started`, `paused`, `resumed`, `decision`, `stopped`, and only on a change of state, except that every `seeked` after which playback continues SHALL be followed by `resumed` (requirement 7.3).
3. WHEN the Shot_Clock position jumps instead of playing on (a seek within the Governing_Clip, or a Replay), THE Element SHALL dispatch `mp-clock` with state `seeked` (PROPOSAL), detail `{ sessionId, nodeId, stepVersion, runId, clockEpoch, state: 'seeked', cause: 'seek' | 'replay', fromMs, atMs }` and a new `clockEpoch`, synchronously and before any `started`, `resumed` or Cue event at the new position. For Replay, `seeked` SHALL already carry the new run's `runId`.
4. WHEN the Host receives `seeked`, THE Host SHALL stop all cue effects at once and pause or stop music, and resume only after `started` or `resumed` and its own gates (C4, Host's answer); this is Host behaviour, recorded here so the Player's events support it.
5. THE Player SHALL NOT request, preload, schedule or play the media of any Cue, and SHALL keep the Player audio spec's ownership rules (requirements 1.2 and 1.5): effects and music stay with the Host.
6. THE Player SHALL NOT dispatch `mp-cue` before the Sequence has started, while it is paused or hidden, after the run switched to manual stepping, or for a Cue at or after the Decision_Point (such a Cue makes the Step invalid; requirement 9).
7. Cue and clock event details SHALL carry no answer, score, child identity or media URL.
8. A seek SHALL NOT reset the run's fired Cues. A Cue skipped by a forward seek, or at exactly the landing position, SHALL NOT fire then; a later forward crossing of a Cue that has not fired MAY fire it once. Replay starts a new run, in which every Cue may fire once again. `runId` SHALL be opaque and new on node entry, Back or resume, and Replay; `clockEpoch` SHALL increase on every `seeked` and never be reused (C4, agreed with Host).

### Requirement 8: Cuts and reduced motion (Recommendation)
**User Story:** As a child who is sensitive to motion, I want cuts without transitions, so that the pictures change without anything sliding or fading.
#### Acceptance Criteria
1. AT every Cut, THE Player SHALL replace the picture, Layers and cast at once, with no interpolation, as staged-scenes requirement 4.3 already requires.
2. UNDER `prefers-reduced-motion: reduce`, THE Player SHALL make every Cut an instant change with no transition animation, and SHALL keep every Cut_Time unchanged: reduced motion SHALL NOT speed up or shorten the Sequence.
3. THE Player SHALL make no live announcement of a Cut in the first version; the Shot picture's `alt` is updated in place, so nothing talks over narration (C5, decided in design).

### Requirement 9: Timed Step fields and validation (PROPOSAL Step fields; Recommendation)
**User Story:** As a Host developer, I want the timed fields to be strict, so that a bad projection is rejected rather than played wrongly.
#### Acceptance Criteria
1. THE Step SHALL carry Cut_Times and Cues only under `stage.clock@1`, in the design's shape: `startMs` on each Shot, and `media.clock` with `governingLine: { index, audioUrl }` and `cues: [{ id, atMs }]` (C6). THE Player SHALL treat a Step as invalid unless the design's rules R1 to R7 hold. The Step SHALL carry no asset, version or rendition ID, `line_id`, marker ID, rights state or Host media URL.
2. IF a Cut_Time or Cue position is not a finite, nonnegative integer number of milliseconds, is out of order, or falls outside its Sequence, THEN THE Player SHALL treat the Step as invalid (staged-scenes requirement 1.5), and SHALL NOT clip, sort or guess.
3. EVERY clocked Step SHALL name exactly one Governing_Clip: the recorded clip of the node's only line, whose `speakerId` is a node speaker or the explicit `'narrator'` sentinel (staged-scenes requirement 13.13). Task and question clips SHALL NOT govern the clock in the first version; they keep their decision-point playback once the Decision_Point is shown, without moving or restarting the clock. `{ index, audioUrl }` is a checked transport locator only; Host resolves Story's stable `line_id` and exact pin before projecting it.
4. THE Step SHALL carry no timed Hotspot, no Hotspot on a Shot before the Decision_Point, no keyframe motion (staged-scenes requirements 5.1 and 8.4), and no trim, gain or loop for any clip (staged-scenes requirement 9.2).
5. Values that the Player cannot check SHALL be checked by the Host before projection (design rules H1 and H2): no Cue may need a stop before node exit, and every saved time SHALL convert to whole, safe-integer milliseconds, or projection is blocked with the field path.

### Requirement 10: Scope boundaries (Recommendation)
**User Story:** As a reviewer, I want the clock's limits stated, so that it is not mistaken for an animation or audio engine.
#### Acceptance Criteria
1. THE Shot_Clock SHALL drive Cuts and Cue events only. It SHALL NOT drive keyframe motion (Open decision S2), word highlighting (which keeps following the clip under the Read to Me pilot), or audio playback.
2. THE Player SHALL make no claim of frame-accurate synchronisation between the Shot_Clock, narration, video and Host audio (staged-scenes requirement 5.4).
3. A node whose media is a video SHALL NOT use the Shot_Clock in the first version; the video governs itself as it does today.
4. Nothing in this spec SHALL change the behaviour of a Step that does not require `stage.clock@1`.

### Requirement 11: Tests and evidence (Recommendation)
**User Story:** As the product owner, I want proof that the clock never hurries the child, so that I can accept it.
#### Acceptance Criteria
1. THE Player SHALL have unit tests, with a fake Time_Source, for: Cuts following a Governing_Clip's position, including a backward seek; no advance while the clip is paused, blocked or failed; a blocked clip offering its Play action while a failed clip offers no retry, and the separate silent-sequence control after a failure; `seeked` dispatched before any Cue at the new position; a stop at the Decision_Point with no Answer submitted; a Silent_Sequence that does not start on an unrelated gesture and does start on Play; Pause, Resume and Replay; a hidden document pausing the clock without resuming on return; mute; Back and resume returning to the first Shot; and the Cue and clock events.
2. THE Player SHALL have Playwright checks in the built Element, with axe on every state, for a narrated Sequence, the same clip-bound Sequence with narration off, a failed clip and reduced motion, using synthetic Shots, clips and plates only.
3. THE tests SHALL show that a Step without `stage.clock@1` behaves exactly as before.
4. Headless results SHALL be reported as Player evidence only, never as device or product acceptance.

## Decisions

All open decisions were settled on 2026-12-04. The design records the reasoning and the owners' comments on PR #83.

| ID | Decision | Owner | Outcome |
|---|---|---|---|
| S1 | Change staged-scenes S1 from "never timed" to "timed by the Shot_Clock under `stage.clock@1`, within this spec's limits". | Product owner with the Story owner | **Approved** by the product owner: optional, child-started, pausable cuts between non-interactive shots, with no answer deadline or lost progress. Story accepted the contract direction (comment 7404030754). `stage.clock@1` stays unreported until requirement 1.5 is met |
| C1 | Silent_Clock implementation and its behaviour at the end of the last Shot. | Player owner, in design | Accumulator over `performance.now()` read on animation frames; pauses when hidden; stops at the Decision_Point (requirement 4.6) |
| C2 | What happens when a Governing_Clip ends before the last Cut_Time. | Player owner, in design | Hold the Shot, offer Replay and Next shot; no hand-over (requirement 3.5) |
| C3 | How turning narration on or off mid-Sequence changes the Time_Source. | Player owner, in design | Pause at the position; never start the clip mid-line (requirements 4.5 and 5.7) |
| C4 | Host reconciliation on `seeked`, and Cue repeats. | Player owner with the Host owner | Host's answer adopted: event identity, jump order, once-per-run crossing (requirements 7.1 to 7.4 and 7.8) |
| C5 | Whether Shot changes are announced. | Player owner, in design | No live announcement in the first version (requirement 8.3) |
| C6 | Step shape for Cut_Times, Cues and the Governing_Clip binding, and Host projection. | Player owner with the Host owner and Stage | Design shape with rules R1 to R7 and Host rules H1 and H2; one governing line per node; clipless Steps invalid (requirement 9) |
| C7 | `stage.clock@1` naming and its place in the Capability list. | Player owner with Spec 6 | Named `stage.clock@1`, requiring `stage.shots@1`; reported only under requirement 1.5 |
| C8 | How a Host pauses or stops a Silent_Sequence. | Player owner with the Host owner | `pauseSequence()` and `stopSequence()`; no Host play or resume (requirements 5.9 and 5.10) |

## Product principle

The product owner approved the clarification on 2026-12-04, and it is applied to `.kiro/steering/product.md` and `docs/prd.md` in the same PR as these amendments:

> - No timers, no failure sounds, no lost progress. "No timers" means no time pressure: no answer deadline, automatic submission or lost progress, and nothing the child needs disappears before they can revisit it. Optional, child-started, pausable cuts between non-interactive shots are allowed.

How "child-started" applies, following the product owner's earlier time-source ruling (2026-12-04: follow the governing clip; with narration off, a silent sequence starts only on an explicit Play): a silent run starts only on the child's Play (requirement 4.1 and 4.2). A narrated run starts with its Governing_Clip, which plays only after the child's gesture in the Player and only with narration on, the child's own setting, under the existing narration gate (requirements 3 and 6.2). It does not need a separate Play press.
