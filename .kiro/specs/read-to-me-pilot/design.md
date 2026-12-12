# Design Document: Read to Me Pilot (Player side)

## Overview

This design covers the Player's part of the Read to Me pilot defined in `mystira-workspace` (PRD `apps/app/docs/prd/features/read-to-me-story-narration.md`, technical spec `apps/app/docs/architecture/read-to-me-technical-spec.md`, PR #5515 at c3c317ef0). It adds four things to the existing `ReadalongText` highlight: compilation of scene timing into Steps, a clock that follows the audio element, tap and keyboard seek, and pause, resume and interruption handling with a small host API. It also closes the auto-advance gap in `Player.tsx` `playLines`.

Starting point (Player `dev` at 9304b8f): the Compiler drops `narration_timestamps` and `media.timestamps`. `ReadalongText.tsx` highlights from `wordTimings` using `wordsFromLineTimings` and `timingFitsClip`, with a clock updated about every 250 ms. There is no seek and no pause control. Speech completion can trigger `autoAdvance`. Nothing here changes the Story YAML schema; per-line timing (granularity B) needs a Mystira schema change and is out of scope.

The Player makes no approval decision. It re-validates timing at render and shows no highlight that fails validation.

### Design decisions

| Decision | Choice | Reason |
|---|---|---|
| Granularity | A only: scene clip, one timing list | B is open in #5515 and needs a schema change owned by Mystira. |
| Conflicting timing sources | Emit no timing | Picking one would risk a false highlight. |
| Clock | `requestAnimationFrame` reading `currentTime`; `timeupdate` fallback | The current 250 ms update lags short words. |
| Auto-advance trigger | Recorded clip `ended` only | Removes the speech-driven advance. |
| Browser speech fallback in an embedded Host | Not decided here | Needs Host and Guardian review per the workspace technical spec. |
| Host event | `mp-narration` with state only | Follows the event privacy rule in tech-spec section 12. |

## Architecture

```mermaid
flowchart LR
  B[Approved bundle<br/>audio + timing] --> H[Host adapter or LocalEngine Compiler]
  H -->|validated Step<br/>line.wordTimings| P[Player]
  P -->|playLine, pause, resume, seek, stop| HK[useNarration]
  HK --> N[NarrationPlayer<br/>external store]
  N -->|transition| M[narrationMachine<br/>pure]
  N --> RV[RecordedVoice<br/>one audio element per line]
  N --> SV[SpeechVoice<br/>speechSynthesis]
  N -->|snapshot: elapsedMs, durationMs, seekable| HK
  HK --> R[ReadalongText]
  R -->|active word highlight| U[Child]
  U -->|tap or key on word| R
  R -->|seek request| HK
  N -->|mp-narration state| E[Element]
  E -->|event| HC[Host chrome]
  HC -->|pauseNarration| E
```

Data flow: an approved bundle reaches the Compiler (LocalEngine) or a Host_Adapter. Either produces a Step whose narrator line carries `wordTimings` only when the rules in requirement 1 hold. The Player renders the line through `ReadalongText`. The Narration_Controller role is split across modules (next section): `NarrationPlayer` owns the voices and the clip clock, the pure `narrationMachine` decides each state change, and `useNarration` gives the Player an immutable snapshot that `ReadalongText` reads. Seek goes back through the hook to `NarrationPlayer`. State changes surface as `mp-narration` events. The Host calls `pauseNarration()` when its own speech starts.

### Coordination item for Baton 9cca1e9d

This spec proposes the following interface for the Spec 5 host integration. The Player does not implement any of it.

1. Host adapter mapping: map approved `AudioUrl`, `Media.Audio` and the timing list into the Step's narrator line, applying requirement 1.9 (same rules as the Compiler, including placeholder resolution before timing).
2. Remove the `MediaBehavior` unsupported fallback in `LegacySceneAdapter.cs` only for scenes that meet this contract. Scenes that do not meet it keep falling back to classic Blazor.
3. Call `pauseNarration()` when the Host's own speech surface starts (Story Guide, AI player voice, push-to-talk).
4. Listen to `mp-narration` to duck and restore music when `music="host"`.
5. Keep `Player:BlazorBridgeEnabled` off until signed-in acceptance (level d) passes.

## Components and Interfaces

### Compiler function contract

New pure function in `src/engine/local/` (name proposed: `compileSceneTiming`), called by `compileScene`:

```ts
compileSceneTiming(input: {
  hasAuthoredLines: boolean;
  audioUrl: string | undefined;          // media.audio
  narrationTimestamps?: TimingItem[];    // preferred
  mediaTimestamps?: TimingItem[];
  lineText: string;                      // displayed text, placeholders already resolved
}): TimingItem[] | undefined
```

Rules, in order: return `undefined` if `hasAuthoredLines` or no `audioUrl`; if both sources exist and differ, return `undefined`; pick `narrationTimestamps` else `mediaTimestamps`; return `undefined` if `lineText` contains an unresolved `[c:...]` placeholder; return the list only if `wordsFromLineTimings(lineText, list)` accepts it (whole word, in order, monotonic, `endMs > startMs`). Otherwise `undefined`. A Host_Adapter reuses this function or an equivalent with the same tests.

### Narration layer (the Narration_Controller)

The requirements' Narration_Controller is four small modules. The `Player` keeps only line sequencing (which line plays next, `advanceLine`) and the auto-advance decision. No module adds a dependency.

| Module | Responsibility |
|---|---|
| `src/voice/narrationMachine.ts` | Pure state machine: `transition(state, event)` and the host-state mapping. No DOM, no React. |
| `src/voice/Voice.ts`, `RecordedVoice.ts`, `SpeechVoice.ts` | One strategy interface and its two voices. A voice does what it is told and reports what happened. |
| `src/voice/NarrationPlayer.ts` | Orchestrates machine and voices; owns the clip clock (`audioClock.ts`) and clip duration; holds the optional speech fallback (off by default). An external store. |
| `src/player/useNarration.ts` | One `NarrationPlayer` per `Player`, read with `useSyncExternalStore`, stopped on unmount. |

`src/player/NarrationControls.tsx` renders the Pause or Resume button from the snapshot status.

#### narrationMachine

```ts
type NarrationState = 'started' | 'paused' | 'resumed' | 'ended' | 'stopped' | 'failed';
type NarrationMachineState =
  | { status: 'idle' }
  | { status: 'playing' | 'paused' | 'ended' | 'blocked' | 'failed'; source: 'recorded'; key: string }
  | { status: 'speaking'; source: 'speech'; key: string; clipHeld: boolean }
  | { status: 'ended' | 'failed'; source: 'speech'; key: string };
type NarrationEvent =
  | { type: 'play'; key: string } | { type: 'pause' } | { type: 'resume' } | { type: 'retry' }
  | { type: 'seek'; mediaPaused: boolean } | { type: 'mediaPaused' }
  | { type: 'ended' } | { type: 'error' } | { type: 'rejected'; name: string | undefined } | { type: 'stop' }
  | { type: 'speechStarted'; key: string } | { type: 'speechEnded' } | { type: 'speechFailed' };
function transition(state: NarrationMachineState, event: NarrationEvent): NarrationMachineState;
function hostNarrationState(previous: NarrationMachineState, event: NarrationEvent, next: NarrationMachineState): NarrationState | undefined;
function clipHeld(state: NarrationMachineState): boolean; // a recorded clip is loaded and usable
```

`transition` is an exhaustive switch. An event that does not apply returns the same object, so a caller detects "no change" by reference. `blocked` is a clip the browser refused to start; it stays loaded. `speaking` with `clipHeld` is speech standing in for a blocked clip that seek can still start.

Behaviour rules owned by the machine:

- `ended` comes only from the clip's `ended` event. The media `pause` that browsers fire at the natural end is not sent to the machine as `mediaPaused`, because `NarrationPlayer` drops a `pause` whose element reports `ended`.
- External pause: `mediaPaused` moves `playing` to `paused` (host state `paused`, Resume offered, no auto-resume) and is a no-op in any other state. `NarrationPlayer` sends it only for a `pause` the Player did not request and whose element has not ended. `visibilitychange` to hidden goes through `pause()`, so it follows the same path; becoming visible does nothing.
- `retry` moves `blocked` to `playing` (host state `started`) and is a no-op elsewhere. Only the Play control sends it.
- `rejected` carries the `DOMException` name. `NotAllowedError` (autoplay or browser policy) goes to `blocked`, never `failed`: no playback, text and Next stay visible, and playback is attempted again only when the child or adult activates a control. Any other rejection, and a clip `error`, go to `failed`: Silent_Mode for that line, no retry. A rejection caused by the Player's own pause, stop or replacement (typically `AbortError`) is part of that request: the state stays `paused` or `stopped`, never `failed`. `NarrationPlayer` gives each play request an attempt id; pause, stop and replacement invalidate it, and a rejection from an invalidated attempt is dropped before it reaches the machine. So `rejected` applies only in `playing` (a live attempt) and is a no-op in `paused`. A seek from speech to a held clip stops speech and invalidates its callbacks first, so a late speech end never advances the line.
- `hostNarrationState` gives the `mp-narration` state for recorded clips: `play` and seek from `ended` or `blocked` give `started`; `resume` and seek from `paused` give `resumed`; `pause`, `ended` and `failed` map to themselves; `stop` gives `stopped` only from `playing` or `paused`. Speech changes are not reported, because whether speech is offered in an embedded Host is open (requirement 7.6).

#### Voice, RecordedVoice and SpeechVoice

```ts
type VoiceEvents = { onPlaying?(): void; onTime?(): void; onPause?(): void; onEnded?(): void; onError?(): void };
interface Voice<Clip> {
  load(clip: Clip, events: VoiceEvents): void;  // releases the previous clip; does not start output
  play(): Promise<void>;                          // rejects with the browser's reason
  pause(): void;
  resume(): Promise<void>;
  seek(positionMs: number): void;
  stop(): void;                                   // ends output, detaches events, releases
  readonly positionMs: number | undefined;
  readonly durationMs: number | undefined;
  readonly paused: boolean;
}
```

- `RecordedVoice` creates one `HTMLAudioElement` per `load`. `resume` and `seek` reuse that element and never construct a new `Audio`. `stop` pauses it, clears its handlers and releases its `src`.
- `SpeechVoice` speaks through `speechSynthesis` with the speaker's `voice.pitch` and `voice.rate` (default 1) and `lang` `af-ZA` for Afrikaans, else `en`. Unavailable speech, a throwing constructor or `speak`, and an utterance error report `onError`. `stop` cancels the browser speech queue. Speech has no Pause control, so `pause`, `resume` and `seek` do nothing.

#### NarrationPlayer (external store)

```ts
type NarrationSnapshot = Readonly<{
  key: string | undefined;                 // the line being narrated
  source: 'recorded' | 'speech' | undefined;
  status: NarrationStatus;
  elapsedMs: number | undefined;           // clip position while the clock runs
  durationMs: number | undefined;          // clip length once known; kept through pause and end
  seekable: boolean;                       // clipHeld(state)
}>;
class NarrationPlayer {
  constructor(options?: { speechFallback?: boolean; onNarrationState?(state: NarrationState): void; recorded?: Voice<RecordedClip>; speech?: Voice<SpeechClip>; document?: VisibilitySource });
  subscribe(listener: () => void): () => void;
  getSnapshot(): NarrationSnapshot;        // the same object until a field changes
  playLine(line: { key: string; text: string; audioUrl?: string; locale: 'en' | 'af'; voice?: SpeakerVoice; onEnded?(): void }): void;
  pause(): void;
  resume(): void;
  retry(): void;                           // the Play control on a blocked clip
  seek(startMs: number): void;             // sets currentTime; plays if paused, ended or blocked
  stop(): void;                            // releases the clip and cancels speech
}
```

Behaviour rules owned by `NarrationPlayer`:

- It plays the line's recorded clip when there is one, otherwise speaks the line. `speechFallback` defaults to false: a clip that goes to `failed` or is `blocked` stays silent for that line (Silent_Mode, requirement 8.3), with the text and Next or choice visible, and is never spoken in its place. A `blocked` clip is recovered with the Play control (requirement 8.4). Lines with no clip are spoken as the primary voice, not as a fallback. The option is the single seam for the open embedded-Host decision (requirement 7.6): turning it on speaks a `failed` clip once per line, and nothing else changes.
- It reads `currentTime` on animation frames while the state is `playing`, from the media `play` event, and also on `timeupdate`; without `requestAnimationFrame` only `timeupdate` drives it. Every change out of `playing`, and every media `pause`, stops the frame loop and clears `elapsedMs`, which clears the highlight.
- Every `playLine` and `stop` advances a token, so late events and `play()` rejections from an earlier clip or utterance do nothing.
- A `pause` event is the Player's own when `pause()` called `recorded.pause()` on an element that was not already paused; `NarrationPlayer` counts those and drops that many events. Any other `pause` while `playing` and not `ended` is external: it invalidates the live attempt (so the `AbortError` that follows is dropped) and sends `mediaPaused`.
- While a recorded line is held, one `visibilitychange` listener is attached to the injected `document` (default the global one). `playLine` attaches it once, and `stop` and replacement remove it. `hidden` calls `pause()`, which is a no-op unless `playing`.
- `onNarrationState` receives `hostNarrationState` results; the Element's `mp-narration` event (task 7.1) attaches there.
- The clip's `ended` calls the line's `onEnded`. On the last line of an `autoAdvance` + `continue` scene, that is the only path that lets the Player submit `continue`. Speech `onend` no longer calls the auto-advance branch of `advanceLine` (task 5.1). Whichever way the speech decision goes, speech completion submits no Answer. `advanceLine` also requires narration to be on when the clip ends, so Replay line with narration off may play the clip but the child keeps navigation manual.

#### useNarration

```ts
function useNarration(options?: NarrationPlayerOptions): {
  narration: NarrationSnapshot; playLine; pause; resume; retry; seek; stop;
};
```

The hook creates one `NarrationPlayer` per component instance, subscribes with `useSyncExternalStore`, and calls `stop()` on unmount. Because the snapshot keeps its identity while nothing changes, the Player re-renders only when a field changes.

The instruction guide clip and the held reveal line do not go through `NarrationPlayer`. Requirement 6 lists them as Competing_Surfaces, so routing them would show the Pause control for them and report them as narration. The reveal's speech uses `SpeechVoice` directly.

### ReadalongText with seekable words

`ReadalongText` keeps its existing validation (`wordsFromLineTimings`, `timingFitsClip`). New behaviour:

- Takes `elapsedMs` and `durationMs` from the narration snapshot for its own line, and `onSeek(startMs)` only while the snapshot is `seekable`.
- When timing is valid and the clip is available, each timed word renders as a button-like element. The line is one tab stop (roving tabindex); Left and Right move between timed words; Enter and Space call `onSeek`.
- Words without valid timing are plain text and not focusable.
- The line is announced once on line change through the existing line container. Word elements carry no live region.
- Highlight style uses theme tokens (`--mp-*`) and an AA contrast pair; `prefers-reduced-motion: reduce` removes transitions.
- Seek is disabled while muted or when the clip is unavailable.

### Player integration

`Player.tsx` renders `NarrationControls`, which shows Pause while the snapshot status is `playing`, Resume while it is `paused`, and Play (Afrikaans "Speel") while it is `blocked`; Play calls `retry()`. Starting a Competing_Surface (instruction replay, held reveal clip, language comparison replay or expansion, word tools) calls `stop()` from `useNarration` through `stopMedia`, as it does today. Node change, mute and unmount call `stop()` through `stopMedia`.

### Element host API

On `MystiraPlayerElement`:

- `pauseNarration(): void`, which calls `NarrationPlayer.pause()` for the current line. It is safe to call when nothing plays.
- Event `mp-narration`, `CustomEvent<NarrationEventDetail>`, `bubbles: true, composed: true`, emitted by the existing `emit` helper. Detail has `sessionId`, `nodeId` and `state` only.
- React export: `PlayerHandle` with `pauseNarration()` through `forwardRef` and `useImperativeHandle`, and an `onNarration?: (detail: NarrationEventDetail) => void` prop.
- `docs/element-host.md` documents the method, the event, the gesture requirement, the media URL rule and the music duck rule.

## Data Models

```ts
type TimingItem = { word: string; startMs: number; endMs: number; charStart?: number; charEnd?: number };

type CompiledLine = {
  speakerId: string | 'narrator';
  text: string;
  audioUrl?: string;
  wordTimings?: { word: string; startMs: number; endMs: number }[]; // only when Valid_Timing
};

type NarrationEventDetail = {
  sessionId: string;
  nodeId: string;
  state: 'started' | 'paused' | 'resumed' | 'ended' | 'stopped' | 'failed';
};
```

`charStart` and `charEnd` are accepted on input and ignored. No Story YAML field is added.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The repository has no property-testing library today. A library (for example fast-check) would be added during implementation. The Compiler, validation and clock-to-word functions are pure and suit property tests. Audio, DOM and event behaviour is checked with example tests.

### Property 1: Compiled timing matches displayed text or is absent

For any scene, any Timing_Source lists and any displayed line text, the compiled line either has no `wordTimings` or has `wordTimings` where every word matches the line text as a whole word in order, times are non-decreasing, and `endMs` is greater than `startMs`.

**Validates: Requirements 1.5, 1.6, 1.7, 2.2, 2.3**

### Property 2: Source preference and conflict

For any scene with no authored lines and with `media.audio`: if both Timing_Sources are present and equal, the output uses that list only when it is Valid_Timing for the displayed text and the text has no unresolved placeholder, and otherwise has no `wordTimings`; if they differ, the output has no `wordTimings`; if only one is present, the output uses it under the same validity condition.

**Validates: Requirements 1.1, 1.2, 1.3**

### Property 3: Authored lines receive no scene timing

For any scene with authored `lines` and any Timing_Sources, no compiled line has `wordTimings`.

**Validates: Requirements 1.4**

### Property 4: Active word is a function of currentTime

For any valid timing list and any `currentTime`, the Active_Word is the item whose range contains `currentTime`, or none, and equal inputs give equal outputs regardless of elapsed wall-clock time.

**Validates: Requirements 3.1, 3.3**

### Property 5: Seek never produces an Answer

For any sequence of word activations and key presses on a timed line, the Engine `respond` call count stays unchanged and the line index, node and interaction state stay unchanged.

**Validates: Requirements 4.1, 4.3**

### Property 6: Speech completion never submits an Answer

For any scene with `autoAdvance`, any combination of missing audio, failed audio, mute and narration off, and any speech completion event, no Answer is submitted.

**Validates: Requirements 7.2, 7.3, 7.4**

### Property 7: Pause then resume reuses the audio element

For any pause and resume sequence on a line, the number of audio elements created for that line is one and the playback position after resume equals the position at pause.

**Validates: Requirements 5.2, 5.3**

### Property 8: Mount cycles leave no playing audio

For any sequence of mount, start, unmount and remount actions, no audio element from an earlier mount is playing after unmount.

**Validates: Requirements 6.5, 8.11**

## Error Handling

| Condition | Behaviour |
|---|---|
| Timing missing | Clip plays, text readable, no highlight, no seek. |
| Timing invalid or mismatched | `wordTimings` dropped for that line only; clip still plays. |
| Sources differ | No timing emitted. |
| Unresolved placeholder | Treated as mismatch; timing dropped. |
| Clip `error`, or `play()` rejected for another reason the Player did not cause (for example `NotSupportedError` or a network or authorization failure) | State `failed`, Silent_Mode for that line, no retry loop, Next or choice stays visible. |
| No user gesture yet | No playback; text and Next stay visible; a Play control starts playback when activated. |
| `play()` rejected with `NotAllowedError` (autoplay or browser policy, possible even after a gesture) | Not a failure. No playback; text and Next stay visible; a Play control is shown and playback is attempted again only when that control is activated. |
| `play()` rejected with `AbortError` after the Player paused, stopped or replaced the element | Part of that stop; state `stopped` or `paused` as requested, never `failed`. |
| Natural end of a clip (`pause` fires before `ended`) | Not an external pause; state `ended`. |
| External pause, hidden tab, `pauseNarration()` | State `paused`, Resume offered, no auto-resume. |
| Timing does not fit the clip | No highlight (`timingFitsClip`). |
| Muted | No playback and no seek. |
| `pauseNarration()` with nothing playing | No effect. |

## Testing Strategy

Property-based testing applies to the pure functions (Properties 1 to 4). It does not apply to audio, DOM or event wiring, which use example tests. Properties 5 to 8 are checked with example-based component tests that cover representative sequences, unless a sequence generator proves cheap to write once a library exists.

- Library: none installed. Implementation would add a property library, at least 100 iterations per property, each test tagged `Feature: read-to-me-pilot, Property N: <text>`.
- Compiler unit tests: source preference, conflict, mismatch, unresolved placeholder, lines-scene not mapped.
- Component tests with a mocked `HTMLAudioElement`: clock follows `currentTime` and does not move when only time passes; seek sets `currentTime` with no `respond` call; pause and resume use the same element with no new `Audio`; visibility and external pause; `pauseNarration`; Competing_Surface stops narration.
- Auto-advance negative tests: no audio, failed audio with speech available, muted. Each has no `respond` call.
- Element tests: event sequence, with no values in detail; unmount stops audio.
- Accessibility: axe, keyboard roving, reduced motion.
- Playwright element harness: one check with a short real audio fixture and timings.

Host integration (Baton 9cca1e9d) and signed-in pilot acceptance are outside this repository and are not tested here.
