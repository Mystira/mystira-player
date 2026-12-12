# Design Document: Shot clock

## Overview

This design answers the open decisions in [requirements.md](./requirements.md) that the Player owns (C1, C2, C3, C5), records the Host and Story answers to C4, C6 and C8, and proposes fail-closed rules for the cases nobody can represent yet. Story, Host and Stage reviewed it on PR #83, and the product owner approved S1 and the product line on 2026-12-04. **Nothing here is implemented, and `stage.clock@1` stays out of `PLAYER_CAPABILITIES` until the implementation and its tests pass (requirement 1.5).**

The shape in one paragraph: one pure state machine holds the clock's position, run identity and fired cues. Its position comes from exactly one Time_Source at a time. With narration on, that is the one governing recorded clip, read through `NarrationPlayer`. With narration off or muted, or after the clip failed, it is a Silent_Clock that starts only on an explicit Play. **In the first version the Silent_Clock is only a mode of a valid, clip-bound Step:** every clocked Step names an authored recorded governing clip, and a Step with no governing clip is invalid. A clipless authored sequence needs its own Step shape and Story contract first. The Shot on screen is a function of the position. The Element reports the clock through `mp-clock` and `mp-cue` events with run identity, and the Host can pause or stop the sequence but never start it. The first version accepts only the cases it can play exactly; everything else makes the Step invalid, and the Host must block projection instead of dropping data.

## Sources

- Player `dev` at `3dc5560` (PR #84; the code is unchanged since #82 `8b65da0`), read on 2026-12-04: `src/voice/NarrationPlayer.ts`, `src/voice/narrationMachine.ts`, `src/voice/audioClock.ts`, `src/voice/foregroundAudio.ts`, `src/element/mystira-player.tsx`, `src/schema/step.ts`, `src/schema/node-base.ts`, `src/engine/types.ts`.
- Requirements in this spec, draft #83 at `531d035` (rebased onto `3dc5560` as `d5ef36d`), and the [staged-scenes design](../staged-scenes/design.md) (proposed `StepShot`, `fromLine`).
- Owner answers on Player #83: Host [C4, C8 and event identity](https://github.com/phoenixvc/mystira-player/pull/83#issuecomment-7402328166) (comment 7402328166); Stage [C6, what Stage saves](https://github.com/phoenixvc/mystira-player/pull/83#issuecomment-7402333977) (comment 7402333977); Story [S1 direction and the governing-clip binding](https://github.com/phoenixvc/mystira-player/pull/83#issuecomment-7402371450) (comment 7402371450).
- Stage's cue contract, `mystira-workspace` #5699 at `8901250e5`, which records the same Story and Host decisions and says the final-decision-shot cue is "not clock-projectable in the first slice". Story #5696 merged to workspace `dev` on 2026-12-04 (`46af35953`); its diff adds no `line_id` or `stage_clock_bindings[]`.
- Owner reviews of this design at `9c7d3e3`: Story ([comment 7403810213](https://github.com/phoenixvc/mystira-player/pull/83#issuecomment-7403810213)), Host (review 6184630705) and Stage (review 6184638767, with line comments 4796428667, 4796429902 and 4796431422). The changes they asked for are applied below and listed under "Review changes".

## Verified current behaviour

These facts constrain the design. Each was read in the files above.

- `NarrationPlayer` publishes a snapshot `{ key, source, status, elapsedMs, durationMs, seekable }`. `elapsedMs` is set only while `status === 'playing'` and is otherwise `undefined`. While playing, `audioClock.ts` reads the clip position on animation frames; without `requestAnimationFrame` it falls back to `timeupdate`.
- Narration statuses are `idle`, `playing`, `paused`, `ended`, `blocked`, `failed` for a recorded clip, and `speaking` for speech, which may stand in for a blocked clip (`clipHeld: true`). Speech has no playback position.
- `NarrationPlayer.seek(startMs)` moves the held clip and plays it when it was paused, ended or blocked. It never changes the line. No snapshot field says that a seek happened.
- Narration pauses on `visibilitychange` to hidden and does not resume on visible.
- The foreground arbiter ranks video above a recorded clip, a scene clip and speech.
- Step `version` is a string (`src/schema/step.ts`). Scene lines are `{ speakerId, text, audioUrl?, wordTimings? }`, and `speakerId` may be `'narrator'`.
- The Element emits `mp-ready`, `mp-node-enter`, `mp-complete`, `mp-narration` `{ sessionId, nodeId, state }`, `mp-answer` and `mp-error`, and has `pauseNarration()`. It has no sequence events or methods.
- `stage.shots@1` was not a supported Capability when this design was written. Staged shots have since shipped (#87, #86, #88), and the capability PR that followed reports it. The shot clock depends on it.

## Ownership

| Concern | Owner | In this design |
|---|---|---|
| Shots, durations, shot-local markers, cue placement | Stage (saved revision) | Not read by the Player |
| Stable `line_id`, governing-clip binding, clip pins | Story (proposed, #5696) | Not read by the Player; stripped from the Step |
| Cut and cue positions in sequence milliseconds, cue aliases, governing-line locator, blocking unrepresentable data | Host projection | Arrives as Step fields under `stage.clock@1` |
| Clock position, Shot on screen, controls, run identity, events | Player | This design |
| Effects, music, their media, gain, loops, reconciliation | Host | Driven by `mp-clock` and `mp-cue` |

## Time source and clock (C1, C2, C3)

### One source at a time

A run has exactly one active Time_Source. There is never a second clock beside a playing clip (requirement 3.1).

| Narration state | Time_Source | Clock behaviour |
|---|---|---|
| Governing clip `playing` | Clip, `elapsedMs` | Position follows the clip |
| `paused`, `blocked`, `ended`, `failed`; `speaking` (speech standing in) | None | Position holds at the last clip position |
| Narration off or muted; or after a failure, once the child presses the silent control | Silent_Clock | Advances only after an explicit Play |

The clock keeps its own last position, because the snapshot drops `elapsedMs` outside `playing`. A buffering or stalled clip does not move `currentTime`, so the position holds without special handling.

**Seek detection (Player-internal change).** The clock must tell a seek from playback without guessing from position deltas. `NarrationPlayer` gains a `seekCount` on its snapshot, incremented on every accepted `seek()` call. A snapshot with a new `seekCount` is a jump. Any other change is playback. A position that moves backwards without a new `seekCount` is held, not treated as a jump, and is reported in development builds as a fault.

### Silent_Clock (C1)

- **Silent playback is a child-started mode of a valid clip-bound Step, never an authored clipless Step** (Story, [comment 7404030754](https://github.com/phoenixvc/mystira-player/pull/83#issuecomment-7404030754)). Every Silent_Sequence runs on a Step that passed R3, with its governing line and `audioUrl`, and uses that Step's `startMs` and cues unchanged. Only three things put it in silent mode: narration off, mute, or a failed clip followed by the child's explicit control.
- An accumulator over `performance.now()`, read on `requestAnimationFrame`: `position = held + (now - startedAt)` while running. No `setTimeout` or `setInterval`.
- It starts only from the sequence's Play control (requirement 4.2). The audio-unlock gesture, a tap on the picture or any key press does not start it.
- It pauses on `visibilitychange` to hidden, and does not resume on visible (requirement 5.5). A hidden tab also stops animation frames, so no time is lost or skipped.
- When the position reaches the Decision_Point's `startMs`, the clock shows that Shot, emits `decision` and stops. Nothing runs past it.
- Without `requestAnimationFrame` the Silent_Clock is unavailable: the Play control is not offered and Next shot stays (requirement 4.4).

### Clip ends early or fails (C2)

- Release validation rejects a cut beyond the registered clip duration (Story's rule; Host enforces it). At runtime the Player does not reject the Step for it, because the duration is known only after metadata loads.
- If the governing clip ends before the Decision_Point, the clock **holds the current Shot**. It emits `paused` and offers Replay and Next shot. It does not hand over to the Silent_Clock in version one.
- If the governing clip fails, the Player follows the Player audio failure rules: the line stays as silent text and the clip is never requested again. The clock holds and emits `paused`. It offers Next shot, Replay and the separate silent control (requirement 3.8). Pressing that control continues from the held position on the Silent_Clock.
- If the governing clip is blocked, the clock holds and the narration layer's Play action stays, as today. When the clip plays, the clock follows it. If speech stands in for the blocked clip, the clock still holds, because speech has no position.

### Narration toggle and mute (C3)

- Turning narration off, or muting, while the clip governs stops the clip through the narration layer. The clock pauses at its position and emits `paused`. The sequence becomes a Silent_Sequence and offers Play to continue from that position (requirement 5.7).
- Turning narration on during a Silent_Sequence pauses the Silent_Clock at its position and emits `paused`. **It does not start the clip in the middle**, because that would invent a playback the authors did not make. The child chooses Play (silent, from the position) or Replay (from the start, with the clip).
- On a clocked node, the Player does not auto-start lines when narration is turned on; the clip starts only at run start or on Replay.

## Controls

While the governing clip runs, the existing narration controls are the sequence's Pause and Resume, because one clip governs the whole sequence. A second Pause button would be a second decision on the same screen. `SequenceControls` (new, next to `NarrationControls`) adds what the narration controls lack.

| Clock state | Narration controls | Sequence controls |
|---|---|---|
| Ready, clip will play | As today | Next shot |
| Ready, silent (clip-bound Step, narration off or muted) | None | Play pictures, Next shot |
| Running on the clip | Pause | Watch again |
| Running silent (same Step) | None | Pause pictures, Watch again |
| Paused (child, Host or hidden) | Resume (clip) | Resume pictures (silent), Watch again |
| Held: clip ended early | As today | Watch again, Next shot |
| Held: clip failed | Failed state, no retry | Carry on without voice, Watch again, Next shot |
| Decision | As today | Watch again |
| Manual (Next shot used) | As today | Next shot until the last Shot, Watch again |
| Stopped | Hidden | None |

- English labels proposed: "Play pictures", "Pause pictures", "Resume pictures", "Watch again", "Carry on without voice". Afrikaans wording comes from the locale owner; this design does not invent it.
- Every control is a real `<button>` with a visible label, reachable by keyboard and meeting WCAG 2.2 AA (requirement 5.8).
- **Next shot ends the clocked run.** Stepping by hand while a clock position exists would put the picture out of step with any later resume. So Next shot is offered only when the clock is not moving forward: before the run starts, and while held. Pressing it switches the node to manual stepping for that run. The clock emits no further events for the run, and Watch again starts a new run from position 0.
- **Watch again** (Replay) starts a new run at position 0 and Shot 0. With narration on, the Player unmuted and the clip not failed, it restarts the governing line from 0 through the foreground arbiter. If the clip is held, it calls `NarrationPlayer.seek(0)`. If no clip is held (for example, narration was off at node entry and turned on during a silent run), `seek()` would do nothing, so it starts the governing line from its beginning through the same line-playback path that node-entry narration uses; Watch again is itself the gesture. Otherwise (narration off, muted, or the clip failed) it never requests the clip: the run starts as a Silent_Sequence and waits for Play.
- **Task and question clips** on a clocked node wait until the Decision_Point Shot is shown, by clock or by hand. Auto-play under O16 then applies unchanged.

## State machine

The machine is pure (no DOM, no timers), like `narrationMachine.ts`. The hook that drives it feeds it source snapshots and control presses, then dispatches the events it returns.

```
ready ──clip plays / Play pictures──▶ running ──reaches last startMs──▶ decision
  │                                   │  ▲
  │                         pause /   │  │ resume (clip or Play pictures)
  │                  hidden / Host /  ▼  │
  │                  toggle / mute    paused
  │                                   │
  │                  clip ends early  ▼
  │                  or fails ─────▶ held ──Carry on without voice──▶ running (silent)
  │
  └──Next shot (from ready or held)──▶ manual
any state ──Watch again──▶ ready (new run)          any state ──stopSequence / notFound / node change──▶ stopped
```

A Host-visible state is emitted only on a change, so repeated pauses produce one `paused`. The one exception is a seek: because the Host stops effects and pauses music on `seeked` and resumes only after `started` or `resumed`, every `seeked` after which playback continues is followed by `resumed`, even if the run was already running.

| Machine transition | `mp-clock` state |
|---|---|
| ready → running (first advance of the run) | `started` |
| running → paused or held | `paused` |
| paused or held → running | `resumed` |
| running → decision | `decision` |
| seek within a run, then playback continues (from running, paused or held; `NarrationPlayer.seek` plays the clip) | `seeked` (`cause: "seek"`), then `resumed` |
| Watch again | `seeked` (`cause: "replay"`, new run) |
| any → stopped | `stopped` |
| ready → manual, held → manual | none |

## Events (PROPOSAL; C4 as answered by Host)

```ts
type ClockIdentity = {
  sessionId: string;
  nodeId: string;
  stepVersion: string;   // Step.version
  runId: string;         // opaque; new on node entry, Back or resume, and Watch again
  clockEpoch: number;    // integer; per Element, increases on every seek and every Watch again, never reused
};

type MpClockDetail = ClockIdentity & (
  | { state: 'started' | 'paused' | 'resumed' | 'decision' | 'stopped'; atMs: number }
  | { state: 'seeked'; cause: 'seek' | 'replay'; fromMs: number; atMs: number }
);

type MpCueDetail = ClockIdentity & { cueId: string; atMs: number };
```

- Both events bubble and are composed, like the existing events. `atMs` is a finite, nonnegative integer sequence position (the clock position rounded down to whole milliseconds; a cue's `atMs` is its Step value). Details carry no answer, score, child identity or URL (requirement 7.7).
- `runId` comes from `crypto.randomUUID()` where available, otherwise from a per-Element counter with a random prefix. It is opaque; the Host must not parse it.
- **Cue crossing.** During forward playback from position `p0` to `p1` within one epoch, the Player fires every cue not yet fired in this run with `p0 < atMs <= p1`, in Step order. At `started` the run's `p0` is treated as just below 0, so a cue at 0 fires right after `started`. Each `(runId, cueId)` fires at most once.
- **Seeks.** A seek never resets the run's fired set. A cue skipped by a forward seek does not fire then, and a cue at exactly the landing position does not fire either. A later forward crossing of a cue that has not fired may fire it once.
- **Order on a jump.** `seeked` is dispatched synchronously first, then `started` or `resumed` when playback continues, then any cues. No cue precedes `seeked` at the new position. For Watch again, `seeked` already carries the new `runId` and a new epoch; `fromMs` is the old run's last position and `atMs` is 0.
- There is no `cause: 'reset'` in version one. No transition emits it, so Host asked for it to be removed rather than left undefined. Back and resume start a new run with `started`, not a `seeked`.
- Host has agreed (review 6184630705) that Watch again's `seeked` carries the new `runId` and epoch, that `paused` covers a clip that ends early or fails, and that Next shot ends timed emission for the run.
- No separate `replayed` state. `seeked` with `cause: 'replay'` covers it.
- **Node change.** Before `mp-node-enter` for a new node, the Player emits `stopped` for a run that has started and not reached `decision`. After `decision`, nothing more is emitted for that run. No event is emitted on unmount, because a detached element's events do not reach the Host's listeners; the Host treats its own unmount as stop.
- `mp-narration` keeps its shipped behaviour for the governing clip. The Host must not rely on the relative order of `mp-narration` and `mp-clock`; cue effects follow `mp-clock`.
- **Host reconciliation** (Host's answer, recorded for review, not Player behaviour): on `seeked` the Host stops all cue effects at once and pauses or stops music, computes the destination music interval privately, and resumes only after `started` or `resumed` and its own gates. `paused` stops one-shots and pauses music. `stopped`, node or Step change, mute, unmount, session end, `notFound` and takedown stop both. The Host dedupes on `(runId, cueId)` and drops events whose `stepVersion` or `runId` is not current.

### What `decision` means, and why version one has no stop signal

- `decision` means the clock reached the decision shot and stopped advancing. The Shot stays on screen and the node is otherwise live. It is not a pause or a stop, and the Host must not need it to stop anything.
- The events carry no signal at an intermediate cut or at a cue's end. Version one adds none. Instead, H1 below makes every cue that would need one unprojectable, so the Host never has to guess when to stop a sound. By construction, no cue effect is still meant to be sounding at `decision`. The only music that may still be playing then is a Release-pinned loop that Host's existing rule lets run to node exit, and it continues until node exit.
- A later version could add Host-projected opaque stop positions (for example `{ id, atMs }` stops dispatched like cues, with the same seek and pause rules). That would need its own owner agreement and a new Capability version. This design does not propose its shape.

## Element interface (PROPOSAL; C8 as answered by Host)

- `pauseSequence(): void`. Idempotent. Pauses whichever source is active, the governing clip through the narration layer or the Silent_Clock. It keeps the Shot on screen and emits `paused` once on a change. It never starts or resumes anything. Before a run has started it does nothing.
- `stopSequence(): void`. For Host teardown and `notFound`. It stops the active source, emits `stopped` once and ends the run. The node then shows the current Shot with no sequence controls and no Watch again. Another run needs a new valid Step.
- `pauseNarration()` is unchanged. While the governing clip runs it pauses the clip, and the clock pauses with it and emits `paused`. It does nothing to a Silent_Clock.
- There is no Host method to play or resume a sequence. Only the child's controls start it.

## Step shape (PROPOSAL; C6)

The shape follows Stage's and Story's answers: the Step carries the Shot schedule, one governing-line locator and opaque cue positions, and nothing else.

```ts
// Added to the staged-scenes StepShot, only under stage.clock@1:
type StepShot = { /* id, imageUrl, alt, layers, characters, overlays, as in staged scenes */
  startMs?: number;            // the Shot's start on the sequence clock
};

// On the node, only under stage.clock@1:
type StepClock = {
  governingLine: {
    index: number;             // position in node.lines; a checked locator, not an identity
    audioUrl: string;          // must equal node.lines[index].audioUrl
  };
  cues?: Array<{ id: string; atMs: number }>;   // id: Release-local opaque alias
};
// node.media.clock?: StepClock   (requires 'stage.clock@1' and 'stage.shots@1')
```

The Step carries no asset, version or rendition ID, no `line_id`, no marker ID, no rights state and no effect or music URL. The Host derives `startMs` from shot durations and each cue's `atMs` from its marker and offset, and owns the alias mapping.

## First-version rules (fail-closed)

`checkStep` treats a Step as invalid (staged-scenes requirement 1.5) unless every rule holds. It never sorts, clips, rounds or guesses (requirement 9.2). Each rule needs agreement from the owners named, because the Host must block projection of anything that breaks it instead of dropping data.

| Rule | Invalid when | Why | Agreement sought from |
|---|---|---|---|
| R1 Capabilities | `media.clock` or any `startMs` without both `stage.clock@1` and `stage.shots@1` in `requires`; or `stage.clock@1` required with no `media.clock` | Requirement 1.4 | Host |
| R2 Shots | Fewer than 2 Shots; any Shot without `startMs`; first `startMs` not 0; `startMs` not finite integers increasing strictly; any Shot with `fromLine` | One schedule per node; no mix with line-bound advance | Host, Stage |
| R3 One governing clip | `governingLine` missing; `index` not an integer in range; the line has no `audioUrl` or a different one; the line's `speakerId` is neither one of the node's speakers nor the explicit sentinel `'narrator'`, or is empty | Story's single speaker-bound line and clip. A clocked Step without a recorded governing clip is invalid, including a clipless silent sequence; silent mode needs this same valid Step | Story: confirmed (7404030754); Host: agreed |
| R4 One line | The node has more than one entry in `lines` | A sequence spanning several clips has no single position. Concatenation, a governing line among others, and task or question clips **as the governing time source** are blocked in version one | Story: confirmed (7404030754); Host: agreed |
| R5 Cues before the decision | Any cue with `atMs` not a finite nonnegative integer, `atMs` decreasing in Step order, duplicate `id`, or `atMs >= ` the last Shot's `startMs` | The clock stops at the Decision_Point, so a cue there or after would never fire. It is rejected rather than projected as `mp-cue` | Story, Host: agreed; Stage: see H1 and H2 |
| R6 No video | The node has `media.video` | Video nodes stay off the clock (requirement 10.3) | Host |
| R7 Hotspots | Hotspots on any Shot before the last | Staged-scenes requirement 4.5; unchanged | none, already agreed |

Resolved in review:

- **R3, narrator lines.** Story and Host accept an explicitly saved `speakerId: 'narrator'` line as speaker-bound for this slice, without an invented `node.speakers` entry, when Story's stable `line_id` and private binding resolve to that exact line and recorded rendition. A missing or implicit speaker does not qualify. The Player cannot see the binding; it checks only the Step fields above.
- **R3, the locator.** `{ index, audioUrl }` is a transport locator only. Host first resolves the private `line_id` and the exact asset, version and playable-rendition pin, verifies the Release rights, and checks that `node.lines[index].audioUrl` is the URL it projected for that same line. Index, text, speaker name or URL alone never selects the authored clip, and there is no scene-audio fallback.
- **R4, one line.** Story accepts one saved speaker-bound line per clocked node for the first narrated slice. Task and question clips keep their decision-point playback: they may play once the decision shot is shown, under the normal foreground rules, without driving or restarting the clock.
- **R5, decision-shot cues.** Story may keep such a cue as saved draft intent. Host either represents it under a separately agreed path outside the clock, or blocks the Release projection explicitly. It is never silently dropped.

### Host projection rules (not checkable by the Player)

The Step carries no cue durations or saved seconds, so the Player cannot check these. Host blocks projection, with the field path, when either fails. Both answer Stage's review.

| Rule | Unprojectable when | Why |
|---|---|---|
| H1 No stop needed before node exit | A non-loop effect's effective end, proved from its exact pinned source, trim and scheduled start, is later than its owning shot's exit or the decision shot's start, or either bound or the end is unknown; a music `end_s` falls before node exit, including one at the decision shot's start; or any cue needs a stop at an intermediate cut | Version one has no stop signal (see "What `decision` means"). Host's existing answer already blocks short music ends; H1 extends it to shot exits and cut-off one-shots. Music that finishes on its own before `decision` needs no stop, but Host must prove that from the exact pin, not assume it |
| H2 Whole milliseconds | A saved seconds value (`timeline.duration`, marker `time`, cue `start_s` or `offset_s`) is not a whole number of milliseconds within the tolerance below; a converted value or any cumulative `startMs` or `atMs` fails `Number.isSafeInteger`; or the converted shot starts are not strictly increasing | R2 and R5 need integers and nothing may round. Host converts each saved value separately, `m = round(s × 1000)`, and accepts it only if `abs(s × 1000 − m) <= 1e-6`. That threshold is a bounded floating-point tolerance of at most 1 ns, which absorbs binary error such as `0.1 × 1000`; it is not mathematical exactness. Host then sums in integer milliseconds, so no error accumulates. A value such as 1.0004 s is rejected with its field path, not moved |

Host confirmed H1 (comment 7404018795) and Stage confirmed H2 with the guards above (line comment 4796499366), both for the first slice only. Neither authorizes `stage.clock@1`, a serving route or a Release.

H2 is a projection gate, not a Stage schema change in this PR. The better long-term fix is a saved precision constraint (whole milliseconds) agreed by Story and Stage, so that an author sees the problem at save time instead of at projection.

## Announcements and reduced motion (C5, requirement 8)

- Version one makes no live announcement of a cut. The Shot's picture carries its own `alt`, which is updated in place. A screen-reader user can pause at any Shot and read its picture's `alt`. Stepping by hand uses Next shot, which is offered before a run starts and while it is held (see Controls), not while paused. Narration is the spoken channel, and a live region would talk over it.
- Cuts are instant replacements in every mode, so reduced motion changes nothing in the clock. It never shortens a Shot.

## Capability gate (C7)

- The machine, events and controls can be built and tested behind the Capability without reporting it. S1 is approved and the design is reviewed; `stage.clock@1` is added to `PLAYER_CAPABILITIES` only once the tests below pass. Host projection, serving and Release gates remain with their owners.
- Until then a Step requiring `stage.clock@1` gets the Unsupported_State, as today.

## Requirement amendments (applied)

After the Story, Host and Stage reviews and the product owner's S1 approval, these are applied to requirements.md:

- Silent_Sequence and requirement 4: a Silent_Sequence is a child-started mode of a valid clip-bound Step; a clipless Step is invalid. Requirement 4.5 and 4.6 record C3 and C1; 4.7 makes Next shot switch the run to manual stepping.
- 3.3 holds only until the Decision_Point; 3.5 records C2; 3.7 refers to 4.7; 3.8 names the proposed label.
- 5.9 and 5.10 add `pauseSequence()` and `stopSequence()` (C8); 5.6 keeps `pauseNarration()` unchanged.
- 6.3 adds `stopped` before `mp-node-enter`, and no event on unmount.
- 7.1 to 7.4, 7.6 and 7.8 (C4): event identity, the closed state set, `seeked` with `cause: 'seek' | 'replay'` and no `reset`, the crossing and repeat rules, and no cues in manual stepping.
- 8.3 records C5.
- 9.1 to 9.3 and 9.5 (C6): the Step shape, R1 to R7, the one governing line (an explicit `'narrator'` counts), and Host rules H1 and H2.
- 1.5, the status line and the decisions table record the S1 approval; the product principle section records the approved wording.
## Alternatives considered

| Question | Options | Choice and why |
|---|---|---|
| Position source with narration on | Clip `currentTime`; wall clock started with the clip; Web Audio clock | Clip position. A wall clock drifts from the voice when the clip buffers or is paused by the browser. |
| Seek detection | Position-delta threshold; explicit `seekCount` | `seekCount`. A threshold misreads slow frames and buffering as seeks. |
| Clip ends early | Hold; hand over to the Silent_Clock | Hold in version one. Story asked for no parallel clock, and a hand-over would show Shots that were timed against speech the child never hears. |
| Narration turned on mid-silent-run | Seek the clip to the position; restart; pause | Pause. Seeking into the middle of a line invents a playback. |
| Several lines | Concatenate positions; govern by one line among several; one line only | One line only, fail-closed, until owners choose (R4). |
| Decision-shot cue | Fire on `decision`; drop it; reject the Step | Reject. Dropping hides authored intent; firing on `decision` is a new semantic nobody has approved. |
| Stopping a cue at a shot exit or music end | Host-projected stop positions; a `cut` state on `mp-clock`; block projection | Block (H1) in version one. Stop positions need an agreed shape and seek and pause rules; blocking is reversible later. |
| Saved seconds to milliseconds | Round; floor; accept whole milliseconds only | Whole milliseconds only (H2). Rounding would move an authored cut or cue without anyone seeing it. |
| Clipless silent sequence | Separate Step shape now; invalid in version one | Invalid. All three owners asked for one clip-bound shape first. |

## Correctness properties

- **P1 One source.** For any sequence of snapshots and presses, at most one Time_Source advances the position at a time, and the position never advances while the governing clip is not `playing` and the Silent_Clock is not running. *Validates 3.1, 3.2, 3.9.*
- **P2 Shot follows position.** Before `decision`, the Shot shown is the one with the largest `startMs <= position`. *Validates 3.3, 3.4.*
- **P3 No time pressure.** No machine transition submits an Answer, and the position never passes the last `startMs`. *Validates 2.1, 2.2, 2.7.*
- **P4 Cues fire once per run.** For any run, each `cueId` fires at most once, only with `p0 < atMs <= p1` on forward playback, and never at or after the last `startMs`. *Validates 7.1, 7.6.*
- **P5 Jump order.** After any seek or Watch again, `seeked` precedes every cue and every `started` or `resumed` of the new position. *Validates 7.3.*
- **P6 Identity.** `clockEpoch` increases on every `seeked` and on nothing else; `runId` changes on node entry, Back, resume and Watch again and on nothing else. *Validates Host event identity.*
- **P7 No silent start.** The Silent_Clock never moves from rest except after the Play pictures, Resume pictures or Carry on without voice control. *Validates 4.1, 4.2.*
- **P8 Validation is closed.** `checkStep` accepts a `media.clock` only when R1 to R7 hold, and never repairs a value. *Validates 9.2.*
- **P9 Silent mode needs the same Step.** A Silent_Sequence runs only on a Step that passed R1 to R7, with its governing line, `startMs` values and cues unchanged. *Validates the Silent_Sequence definition and R3.*

## Test plan (no tests written yet)

Tests are a separate step after implementation and need their own approved plan. The intended coverage:

- Property tests (fast-check) for the pure machine with a fake Time_Source: P1 to P7, including backward and forward seeks, blocked, failed and early-ended clips, narration toggles, mute, hidden documents, `pauseSequence()`, `stopSequence()` and node change.
- Property tests for `checkStep`: P8 over generated Steps, one case per rule R1 to R7, including an accepted `'narrator'` governing line and a rejected clipless Step. H1 and H2 are Host tests.
- Unit tests for the Silent_Clock with injected `now()`, frame scheduler and visibility source; and for `NarrationPlayer.seekCount`.
- Component tests for `SequenceControls`: the control table above, labels, keyboard reach.
- Element tests for `mp-clock` and `mp-cue` details and order, and the new methods.
- Playwright with axe in the built Element for a narrated sequence, the same clip-bound sequence with narration off, a failed clip and reduced motion, using synthetic Shots, clips and plates only.
- A regression check that a Step without `stage.clock@1` behaves exactly as before (requirement 10.4).
- Headless results are Player evidence only. They do not prove Host projection, device behaviour or product acceptance.
