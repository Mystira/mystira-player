/**
 * The foreground arbiter: at most one Player-owned audio source holds the foreground at a time. Player audio spec
 * (`.kiro/specs/player-audio`), task 2.1; requirements 3.1, 3.2, 3.3, 3.7, 7.7 and 7.8. Not wired into the Player yet
 * (that is task 3.1), and no Host interface is added here.
 *
 * The core is pure (`transition`), like `narrationMachine`: it returns the next state and the side effects to run.
 * `ForegroundArbiter` runs those effects on each source's controls and is an external store, like `NarrationPlayer`.
 *
 * Rules:
 * - Rank, highest first: `video`, `clip` (a recorded line or task clip), `sceneClip`, `speech`.
 * - One holder at a time. A holder is `playing` or `paused`; a paused holder still holds the foreground.
 * - A request from a higher rank than the holder is granted and stops the holder. Nothing resumes it automatically.
 * - A request from a lower rank than the holder is refused, whether the holder is playing or paused.
 * - Equal rank: a new request of the same rank replaces the holder, which is stopped. This matches `NarrationPlayer`,
 *   where playing the next line releases the clip of the line before. A paused holder continues only through an
 *   explicit `resume` with its own grant, never through a new request.
 * - `pauseAll` leaves nothing playing: a video or clip is paused and keeps its place; browser speech cannot be paused and
 *   resumed, so it is stopped and released (as `NarrationPlayer.pauseNarration` does). Nothing starts afterwards on its own.
 * - `stopAll` stops and releases the holder.
 * - Mute: while muted every request and every resume is refused. Turning mute on pauses a video and stops any other
 *   source (requirement 7.7: stop narration and speech, pause the video). Turning mute off starts nothing (7.9).
 * - Stale grants (an earlier holder, or a grant from before a stop) are ignored by `paused`, `resume` and `release`.
 * - Callbacks: listeners and source controls may call back into the arbiter synchronously (a Host pausing as soon as
 *   it hears a source start). `request` and `resume` report the state after those calls: a grant that was stopped or
 *   replaced comes back `superseded`, and one that was paused comes back `granted` with `paused: true`, to be started
 *   only by `resume`. This is the same guarantee `NarrationPlayer` gives a Host that calls `pauseNarration()` from a
 *   synchronous `started` callback.
 */

export type ForegroundSource = 'video' | 'clip' | 'sceneClip' | 'speech';

/** Highest first. */
export const FOREGROUND_RANK: readonly ForegroundSource[] = ['video', 'clip', 'sceneClip', 'speech'];

const rank = (source: ForegroundSource) => FOREGROUND_RANK.length - FOREGROUND_RANK.indexOf(source);

export type Holder = { readonly grant: number; readonly source: ForegroundSource; readonly status: 'playing' | 'paused' };

export type ArbiterState = { readonly holder: Holder | undefined; readonly muted: boolean; readonly nextGrant: number };

export type ArbiterEvent =
  /** A source asks to start. */
  | { type: 'request'; source: ForegroundSource }
  /** The source with this grant paused itself (the child pressed Pause, the tab was hidden). */
  | { type: 'paused'; grant: number }
  /** The child asked the paused source with this grant to continue. */
  | { type: 'resume'; grant: number }
  /** The source with this grant ended, failed or was stopped by its owner. */
  | { type: 'release'; grant: number }
  | { type: 'pauseAll' }
  | { type: 'stopAll' }
  | { type: 'mute'; muted: boolean };

export type ArbiterEffect = { type: 'pause' | 'stop'; grant: number };

/**
 * `paused: true`: granted, but a callback paused it before the request returned. Hold the grant and do not start; only
 * `resume(grant)` may start it. `superseded`: a callback stopped or replaced it before the request returned.
 */
export type RequestOutcome = { granted: true; grant: number; paused?: true } | { granted: false; reason: 'muted' | 'outranked' | 'superseded' };

export type TransitionResult = { state: ArbiterState; effects: ArbiterEffect[]; outcome?: RequestOutcome; resumed?: boolean };

/** Frozen, so no caller can change how a new arbiter starts. */
export const initialArbiterState: ArbiterState = Object.freeze({ holder: undefined, muted: false, nextGrant: 1 });

/** Pure: the next state, the effects to run on the sources' controls, and the outcome of a request or resume. */
export function transition(state: ArbiterState, event: ArbiterEvent): TransitionResult {
  const { holder } = state;
  switch (event.type) {
    case 'request': {
      if (state.muted) return { state, effects: [], outcome: { granted: false, reason: 'muted' } };
      if (holder && rank(event.source) < rank(holder.source)) return { state, effects: [], outcome: { granted: false, reason: 'outranked' } };
      const grant = state.nextGrant;
      return {
        state: { ...state, holder: { grant, source: event.source, status: 'playing' }, nextGrant: grant + 1 },
        effects: holder ? [{ type: 'stop', grant: holder.grant }] : [],
        outcome: { granted: true, grant },
      };
    }
    case 'paused':
      if (!holder || holder.grant !== event.grant || holder.status !== 'playing') return { state, effects: [] };
      // Speech cannot be paused and resumed; a speech source that stops of its own accord should release.
      if (holder.source === 'speech') return { state: { ...state, holder: undefined }, effects: [] };
      return { state: { ...state, holder: { ...holder, status: 'paused' } }, effects: [] };
    case 'resume':
      if (state.muted || !holder || holder.grant !== event.grant || holder.status !== 'paused') return { state, effects: [], resumed: false };
      return { state: { ...state, holder: { ...holder, status: 'playing' } }, effects: [], resumed: true };
    case 'release':
      if (!holder || holder.grant !== event.grant) return { state, effects: [] };
      return { state: { ...state, holder: undefined }, effects: [] };
    case 'pauseAll':
      if (!holder || holder.status !== 'playing') return { state, effects: [] };
      if (holder.source === 'speech') return { state: { ...state, holder: undefined }, effects: [{ type: 'stop', grant: holder.grant }] };
      return { state: { ...state, holder: { ...holder, status: 'paused' } }, effects: [{ type: 'pause', grant: holder.grant }] };
    case 'stopAll':
      if (!holder) return { state, effects: [] };
      return { state: { ...state, holder: undefined }, effects: [{ type: 'stop', grant: holder.grant }] };
    case 'mute': {
      if (!event.muted) return { state: { ...state, muted: false }, effects: [] };
      if (!holder) return { state: { ...state, muted: true }, effects: [] };
      if (holder.source === 'video') {
        return holder.status === 'playing'
          ? { state: { ...state, muted: true, holder: { ...holder, status: 'paused' } }, effects: [{ type: 'pause', grant: holder.grant }] }
          : { state: { ...state, muted: true }, effects: [] };
      }
      return { state: { ...state, muted: true, holder: undefined }, effects: [{ type: 'stop', grant: holder.grant }] };
    }
  }
}

/** What the arbiter calls on a source. Each call is a command; the source must not start itself again afterwards. */
export type SourceControl = { pause: () => void; stop: () => void };

/** Published frozen: a subscriber cannot change what the others read. */
export type ArbiterSnapshot = { readonly holder: Holder | undefined; readonly muted: boolean };

/**
 * Runs `transition` and applies its effects to the controls of the sources it granted. An external store for
 * `useSyncExternalStore`. The source starts its own playback only after `request` returns `granted`.
 */
export class ForegroundArbiter {
  private state: ArbiterState = initialArbiterState;
  private snapshot: ArbiterSnapshot = Object.freeze({ holder: this.state.holder, muted: this.state.muted });
  private readonly controls = new Map<number, SourceControl>();
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = (): ArbiterSnapshot => this.snapshot;

  /**
   * Asks for the foreground. On `granted` without `paused`, start playback and keep the grant for `paused`, `resume`
   * and `release`. Listeners and source controls may call back into the arbiter synchronously; the outcome is checked
   * against the state after those calls, so permission to start is never returned for a grant that no longer plays.
   */
  request = (source: ForegroundSource, control: SourceControl): RequestOutcome => {
    const outcome = this.apply({ type: 'request', source }, control).outcome!;
    if (!outcome.granted) return outcome;
    const holder = this.state.holder;
    if (!holder || holder.grant !== outcome.grant) return { granted: false, reason: 'superseded' };
    return holder.status === 'paused' ? { granted: true, grant: outcome.grant, paused: true } : outcome;
  };

  /** The source paused itself. */
  paused = (grant: number): void => { this.apply({ type: 'paused', grant }); };

  /** An explicit, child-initiated resume. Returns false (and the source must stay paused) when it is refused. */
  resume = (grant: number): boolean => {
    const resumed = this.apply({ type: 'resume', grant }).resumed === true;
    // A callback may have paused, stopped or replaced it before this returns.
    return resumed && this.state.holder?.grant === grant && this.state.holder.status === 'playing';
  };

  /** The source ended, failed or stopped itself. */
  release = (grant: number): void => { this.apply({ type: 'release', grant }); };

  pauseAll = (): void => { this.apply({ type: 'pauseAll' }); };

  stopAll = (): void => { this.apply({ type: 'stopAll' }); };

  setMuted = (muted: boolean): void => { this.apply({ type: 'mute', muted }); };

  /**
   * Applies one event. Ordering matters because listeners and source controls may call back into the arbiter
   * synchronously: the new state and the new holder's control are in place before any callback runs, and the controls
   * the effects need are captured first. Source effects run before listeners are told, so a listener that starts a
   * replacement does so after the old source has stopped (they may share one underlying player). The snapshot is
   * always taken from the current state, and only published when a nested call has not already published it.
   */
  private apply(event: ArbiterEvent, control?: SourceControl): TransitionResult {
    const result = transition(this.state, event);
    this.state = result.state;
    if (control && result.outcome?.granted) this.controls.set(result.outcome.grant, control);
    const calls = result.effects.map((effect) => ({ effect, control: this.controls.get(effect.grant) }));
    // Only the current holder keeps a control, so nothing can be paused or stopped through a stale grant.
    for (const grant of [...this.controls.keys()]) if (grant !== this.state.holder?.grant) this.controls.delete(grant);
    try {
      for (const { effect, control: target } of calls) {
        if (effect.type === 'pause') target?.pause(); else target?.stop();
      }
    } finally {
      // Even if a source's control throws, subscribers still see the state the arbiter now holds.
      if (this.snapshot.holder !== this.state.holder || this.snapshot.muted !== this.state.muted) this.publish();
    }
    return result;
  }

  private publish(): void {
    const { holder, muted } = this.state;
    this.snapshot = Object.freeze({ holder: holder && Object.freeze(holder), muted });
    for (const listener of [...this.listeners]) listener();
  }
}

/**
 * Drives a `NarrationPlayer` as a foreground source. Its `pauseNarration` already pauses a clip (keeping its place)
 * and stops speech, which is what the arbiter's `pause` means; `stop` releases the clip and cancels speech.
 */
export function narrationControl(player: { pauseNarration: () => void; stop: () => void }): SourceControl {
  return { pause: () => player.pauseNarration(), stop: () => player.stop() };
}
