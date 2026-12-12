import { startAudioClock } from './audioClock';
import { clipHeld, hostNarrationState, idleState, transition, type NarrationEvent, type NarrationMachineState, type NarrationSource, type NarrationState, type NarrationStatus } from './narrationMachine';
import { RecordedVoice, type RecordedClip } from './RecordedVoice';
import { SpeechVoice, type SpeechClip } from './SpeechVoice';
import type { Voice } from './Voice';

/** What the renderer needs about narration. A new object only when a field changes. */
export type NarrationSnapshot = Readonly<{
  /** The line being narrated; the renderer ignores the rest when it shows another line. */
  key: string | undefined;
  source: NarrationSource | undefined;
  status: NarrationStatus;
  /** Clip position while the clock runs (recorded clip playing); otherwise `undefined`, which clears the highlight. */
  elapsedMs: number | undefined;
  /** Length of the loaded clip once known. Survives pause and end so timing is still checked against the clip. */
  durationMs: number | undefined;
  /** A recorded clip is loaded and usable, so its words may seek. */
  seekable: boolean;
}>;

export type NarrationLine = SpeechClip & {
  key: string;
  audioUrl?: string;
  /** The line's clip or speech reached its natural end. `source` says which, so only a recorded clip can drive auto-advance. */
  onEnded?: (source: 'recorded' | 'speech') => void;
};

export type NarrationPlayerOptions = {
  /**
   * Speak the line when its recorded clip fails. Defaults to false: a failed or blocked clip leaves the line in Silent_Mode.
   * The single seam for the open embedded-Host speech decision (requirement 7.6). Lines with no clip are always spoken.
   */
  speechFallback?: boolean;
  /** Host-facing state changes, for the `mp-narration` event (task 7.1). */
  onNarrationState?: (state: NarrationState) => void;
  recorded?: Voice<RecordedClip>;
  speech?: Voice<SpeechClip>;
  /** Where `visibilitychange` is heard. Defaults to the global `document`; tests pass a stand-in. */
  document?: VisibilitySource;
};

/** The part of `Document` that the visibility pause uses. */
export type VisibilitySource = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

function snapshotOf(state: NarrationMachineState, elapsedMs: number | undefined, durationMs: number | undefined): NarrationSnapshot {
  const seekable = clipHeld(state);
  return {
    key: state.status === 'idle' ? undefined : state.key,
    source: state.status === 'idle' ? undefined : state.source,
    status: state.status,
    elapsedMs: state.status === 'playing' ? elapsedMs : undefined,
    durationMs: seekable ? durationMs : undefined,
    seekable,
  };
}

const sameSnapshot = (a: NarrationSnapshot, b: NarrationSnapshot) => a.key === b.key && a.source === b.source && a.status === b.status
  && a.elapsedMs === b.elapsedMs && a.durationMs === b.durationMs && a.seekable === b.seekable;

/**
 * Says one line at a time: the recorded clip when there is one, otherwise browser speech, and speech in place of a clip
 * that failed only when `speechFallback` is set. Owns the clip clock and duration. An external store for `useSyncExternalStore`.
 */
export class NarrationPlayer {
  private state: NarrationMachineState = idleState;
  private line: NarrationLine | undefined;
  /** Increases with every line and every stop, so late callbacks from an earlier line do nothing. */
  private token = 0;
  /** Increases with every speech start, line change, stop and hand-over to the clip, so late speech callbacks do nothing. */
  private speechToken = 0;
  /** Increases with every play request, pause, stop and element replacement; a rejection from an older request is the Player's own doing and is ignored. */
  private attempt = 0;
  private fallbackStarted = false;
  /** Pauses requested through `recorded.pause()` whose `pause` event has not arrived yet. Those events are the Player's own. */
  private ownPauses = 0;
  private visibilityOn: VisibilitySource | undefined;
  private elapsedMs: number | undefined;
  private durationMs: number | undefined;
  private stopFrames: (() => void) | undefined;
  private snapshot: NarrationSnapshot = snapshotOf(idleState, undefined, undefined);
  private readonly listeners = new Set<() => void>();
  private readonly recorded: Voice<RecordedClip>;
  private readonly speech: Voice<SpeechClip>;
  private readonly speechFallback: boolean;
  private readonly onNarrationState: ((state: NarrationState) => void) | undefined;
  private readonly document: VisibilitySource | undefined;

  constructor(options: NarrationPlayerOptions = {}) {
    this.document = options.document ?? (typeof document === 'undefined' ? undefined : document);
    this.recorded = options.recorded ?? new RecordedVoice();
    this.speech = options.speech ?? new SpeechVoice();
    this.speechFallback = options.speechFallback ?? false;
    this.onNarrationState = options.onNarrationState;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = (): NarrationSnapshot => this.snapshot;

  /** Starts a line. A clip still held from an earlier line is released first, silently. */
  playLine = (line: NarrationLine): void => {
    const token = this.release();
    this.line = line;
    this.fallbackStarted = false;
    if (!line.audioUrl) { this.speak(); return; }
    const live = () => token === this.token;
    this.recorded.load({ url: line.audioUrl }, {
      onPlaying: () => { if (live()) this.startClock(); },
      onTime: () => { if (live()) this.tick(); },
      onPause: (ended) => { if (live()) this.onMediaPause(ended); },
      onEnded: () => { if (!live()) return; this.stopClock(); this.dispatch({ type: 'ended' }); this.publish(); line.onEnded?.('recorded'); },
      onError: () => { if (live()) this.dispatch({ type: 'error' }); },
    });
    this.dispatch({ type: 'play', key: line.key });
    this.listenForHidden();
    // Already hidden (the tab went away while the line was being prepared): load but do not play; Resume is offered (requirement 6.3).
    if (this.document?.visibilityState === 'hidden') this.pause();
    else if (this.mayStart(token)) this.startPlayback(token);
  };

  /** Pauses the recorded clip and keeps its position. The highlight clears because the clock stops. */
  pause = (): void => {
    if (this.dispatch({ type: 'pause' })) {
      // Pausing aborts a play() still pending: that rejection is this request, not a failure.
      this.attempt += 1;
      // An element that is already paused fires no event, so only a pause that will fire one is counted.
      if (!this.recorded.paused) this.ownPauses += 1;
      this.recorded.pause();
    }
  };

  /**
   * The Host's pause (its own speech surface started). A playing clip is paused as by Pause: position kept, Resume offered.
   * Browser speech cannot be paused and resumed, so it is stopped. Never starts audio; does nothing when idle.
   */
  pauseNarration = (): void => {
    if (this.state.status === 'speaking') this.stop();
    else this.pause();
  };
  /** The Play control on a blocked clip. Tries the held clip again; nothing else retries playback. */
  retry = (): void => {
    if (this.dispatch({ type: 'retry' }) && this.mayStart(this.token)) this.startPlayback(this.token);
  };

  /** Continues the same clip from the kept position. Never loads a new one. */
  resume = (): void => {
    if (this.dispatch({ type: 'resume' }) && this.mayStart(this.token)) this.startPlayback(this.token);
  };

  /** Moves the held clip to `startMs`; plays it when it was paused, finished or blocked. Never changes the line. */
  seek = (startMs: number): void => {
    if (!clipHeld(this.state)) return;
    if (this.state.status === 'speaking') {
      // Hand over from speech to the held clip: drop speech callbacks, then silence it, before the clip starts.
      this.speechToken += 1;
      this.speech.stop();
    }
    this.recorded.seek(startMs);
    if (this.dispatch({ type: 'seek', mediaPaused: this.recorded.paused }) && this.mayStart(this.token)) this.startPlayback(this.token);
  };

  /** Ends all narration, releases the clip and cancels browser speech. */
  stop = (): void => {
    this.release();
    this.speech.stop();
    this.dispatch({ type: 'stop' });
    this.publish();
  };

  private release(): number {
    this.token += 1;
    this.speechToken += 1;
    this.attempt += 1;
    this.ownPauses = 0;
    this.ignoreHidden();
    this.recorded.stop();
    this.line = undefined;
    this.stopClock();
    this.durationMs = undefined;
    return this.token;
  }

  /** The element fired `pause`. Only one the Player did not ask for, before the natural end, and with the element still paused, is an interruption (a seek may have restarted it before this event ran). */
  private onMediaPause(ended: boolean): void {
    this.stopClock();
    if (this.ownPauses > 0) this.ownPauses -= 1;
    else if (!ended && this.state.status === 'playing' && this.recorded.paused) {
      // The browser rejects a pending play() with AbortError after a pause; that rejection belongs to this pause.
      this.attempt += 1;
      this.dispatch({ type: 'mediaPaused' });
    }
    this.publish();
  }

  /** One listener per player while a line is held. `release` removes it, so `stop` and unmount leave none behind. */
  private listenForHidden(): void {
    if (this.visibilityOn || !this.document) return;
    this.visibilityOn = this.document;
    this.document.addEventListener('visibilitychange', this.onVisibility);
  }

  private ignoreHidden(): void {
    this.visibilityOn?.removeEventListener('visibilitychange', this.onVisibility);
    this.visibilityOn = undefined;
  }

  /** Hidden pauses a playing clip like Pause does. Becoming visible again does nothing: the child resumes. */
  private onVisibility = (): void => {
    if (this.visibilityOn?.visibilityState === 'hidden') this.pause();
  };

  /**
   * Whether a play request may still start audio. dispatch tells the Host before playback starts, and a Host that answers
   * synchronously can pause or stop. The clip then stays loaded and paused, and Resume plays it.
   */
  private mayStart(token: number): boolean {
    return token === this.token && this.state.status === 'playing';
  }

  private startPlayback(token: number): void {
    this.attempt += 1;
    const attempt = this.attempt;
    void this.recorded.play().catch((reason: unknown) => {
      if (token === this.token && attempt === this.attempt) this.dispatch({ type: 'rejected', name: reason instanceof DOMException ? reason.name : undefined });
    });
  }

  private speak(): void {
    const line = this.line;
    if (!line) return;
    this.fallbackStarted = true;
    this.speechToken += 1;
    const speechToken = this.speechToken;
    const live = () => speechToken === this.speechToken;
    this.speech.load(line, {
      onEnded: () => { if (!live()) return; this.dispatch({ type: 'speechEnded' }); line.onEnded?.('speech'); },
      onError: () => { if (live()) this.dispatch({ type: 'speechFailed' }); },
    });
    this.dispatch({ type: 'speechStarted', key: line.key });
    void this.speech.play();
  }

  /** Applies an event; returns whether the state changed. */
  private dispatch(event: NarrationEvent): boolean {
    const previous = this.state;
    const next = transition(previous, event);
    if (next === previous) return false;
    this.state = next;
    if (next.status !== 'playing') this.stopClock();
    const hostState = hostNarrationState(previous, event, next);
    if (hostState) this.onNarrationState?.(hostState);
    this.publish();
    // Optional fallback (off by default): a failed clip is spoken instead, once per line. A blocked clip never is: it offers Play (requirement 8.4).
    if (next.status === 'failed' && next.source === 'recorded' && this.speechFallback && !this.fallbackStarted) this.speak();
    return true;
  }

  private startClock(): void {
    this.endFrames();
    this.tick();
    this.stopFrames = startAudioClock(() => this.tick());
  }

  private tick(): void {
    if (this.state.status !== 'playing') return;
    this.elapsedMs = this.recorded.positionMs;
    this.durationMs = this.recorded.durationMs ?? this.durationMs;
    this.publish();
  }

  private stopClock(): void {
    this.endFrames();
    this.elapsedMs = undefined;
  }

  private endFrames(): void {
    this.stopFrames?.();
    this.stopFrames = undefined;
  }

  private publish(): void {
    const next = snapshotOf(this.state, this.elapsedMs, this.durationMs);
    if (sameSnapshot(this.snapshot, next)) return;
    this.snapshot = Object.freeze(next);
    this.listeners.forEach((listener) => listener());
  }
}
