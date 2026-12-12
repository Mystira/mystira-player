import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { FOREGROUND_RANK, ForegroundArbiter, initialArbiterState, narrationControl, transition, type ArbiterEvent, type ArbiterState, type ForegroundSource } from './foregroundAudio';

const source = fc.constantFrom<ForegroundSource>(...FOREGROUND_RANK);
/** Events over a small grant range, so stale and current grants both occur. */
const event: fc.Arbitrary<ArbiterEvent> = fc.oneof(
  { weight: 4, arbitrary: source.map((s) => ({ type: 'request' as const, source: s })) },
  { weight: 2, arbitrary: fc.integer({ min: 1, max: 12 }).map((grant) => ({ type: 'paused' as const, grant })) },
  { weight: 2, arbitrary: fc.integer({ min: 1, max: 12 }).map((grant) => ({ type: 'resume' as const, grant })) },
  { weight: 2, arbitrary: fc.integer({ min: 1, max: 12 }).map((grant) => ({ type: 'release' as const, grant })) },
  fc.constant({ type: 'pauseAll' as const }),
  fc.constant({ type: 'stopAll' as const }),
  fc.boolean().map((muted) => ({ type: 'mute' as const, muted })),
);
/** The specified order (requirement 3.2), owned by the test so a change to the production order fails it. */
const EXPECTED_RANK: readonly ForegroundSource[] = ['video', 'clip', 'sceneClip', 'speech'];
const rankOf = (s: ForegroundSource) => EXPECTED_RANK.length - EXPECTED_RANK.indexOf(s);

/** A model of the sources the arbiter commands: which grants are currently playing or paused on their own side. */
function runModel(events: ArbiterEvent[]) {
  let state: ArbiterState = initialArbiterState;
  const live = new Map<number, 'playing' | 'paused'>();
  const steps: { before: ArbiterState; event: ArbiterEvent; after: ArbiterState; effects: { type: string; grant: number }[]; outcome?: unknown; resumed?: boolean; live: Map<number, 'playing' | 'paused'> }[] = [];
  for (const e of events) {
    const before = state;
    const result = transition(state, e);
    state = result.state;
    for (const effect of result.effects) {
      if (effect.type === 'stop') live.delete(effect.grant);
      else if (live.get(effect.grant) === 'playing') live.set(effect.grant, 'paused');
    }
    // A source starts only when it is granted, and continues only when its resume is accepted.
    if (result.outcome?.granted) live.set(result.outcome.grant, 'playing');
    if (e.type === 'resume' && result.resumed) live.set(e.grant, 'playing');
    if (e.type === 'paused' && before.holder?.grant === e.grant) { if (before.holder.source === 'speech') live.delete(e.grant); else live.set(e.grant, 'paused'); }
    if (e.type === 'release' && before.holder?.grant === e.grant) live.delete(e.grant);
    steps.push({ before, event: e, after: state, effects: result.effects, outcome: result.outcome, resumed: result.resumed, live: new Map(live) });
  }
  return steps;
}

describe('ForegroundArbiter transition', () => {
  // Feature: player-audio, Property 1: At most one foreground source plays
  // Validates: Requirements 3.1, 3.3, 12.1
  it('never has more than one source playing, on the arbiter or on the sources it commands', () => {
    fc.assert(fc.property(fc.array(event, { maxLength: 40 }), (events) => {
      for (const step of runModel(events)) {
        expect([...step.live.values()].filter((status) => status === 'playing').length).toBeLessThanOrEqual(1);
        expect([...step.live.keys()].length).toBeLessThanOrEqual(1);
        if (step.after.holder) expect(step.live.get(step.after.holder.grant)).toBe(step.after.holder.status);
        else expect(step.live.size).toBe(0);
      }
    }), { numRuns: 500 });
  });

  // Feature: player-audio, Property 2: Higher rank preempts and lower rank is refused
  // Validates: Requirements 3.2, 3.3
  it('grants a higher request and stops the holder, refuses a lower one, and replaces an equal one', () => {
    fc.assert(fc.property(fc.array(event, { maxLength: 30 }), source, (prefix, next) => {
      const steps = runModel(prefix);
      const before = steps.at(-1)?.after ?? initialArbiterState;
      const result = transition(before, { type: 'request', source: next });
      if (before.muted) {
        expect(result.outcome).toEqual({ granted: false, reason: 'muted' });
        expect(result.effects).toEqual([]);
        return;
      }
      if (!before.holder) { expect(result.outcome?.granted).toBe(true); expect(result.effects).toEqual([]); return; }
      if (rankOf(next) < rankOf(before.holder.source)) {
        expect(result.outcome).toEqual({ granted: false, reason: 'outranked' });
        expect(result.state).toBe(before);
        expect(result.effects).toEqual([]);
      } else {
        expect(result.outcome?.granted).toBe(true);
        expect(result.effects).toEqual([{ type: 'stop', grant: before.holder.grant }]);
        expect(result.state.holder).toMatchObject({ source: next, status: 'playing' });
      }
    }), { numRuns: 500 });
  });

  it('never resumes a source it stopped or paused: only an accepted resume of the current grant plays again', () => {
    fc.assert(fc.property(fc.array(event, { maxLength: 40 }), (events) => {
      const everStopped = new Set<number>();
      for (const step of runModel(events)) {
        for (const effect of step.effects) if (effect.type === 'stop') everStopped.add(effect.grant);
        for (const grant of everStopped) expect(step.live.has(grant)).toBe(false);
        const wasPaused = step.before.holder?.status === 'paused';
        const nowPlaying = step.after.holder?.status === 'playing' && step.after.holder.grant === step.before.holder?.grant;
        if (wasPaused && nowPlaying) expect(step.event).toEqual({ type: 'resume', grant: step.before.holder!.grant });
      }
    }), { numRuns: 500 });
  });

  // Feature: player-audio, Property 5: pauseForegroundAudio leaves nothing playing
  // Validates: Requirements 3.7, 5.4
  it('leaves nothing playing after pauseAll, and nothing plays again until a new grant or an explicit resume', () => {
    fc.assert(fc.property(fc.array(event, { maxLength: 30 }), fc.array(event.filter((e) => e.type !== 'request' && e.type !== 'resume'), { maxLength: 15 }), (prefix, after) => {
      const steps = runModel([...prefix, { type: 'pauseAll' }, ...after]);
      for (const step of steps.slice(prefix.length)) expect([...step.live.values()]).not.toContain('playing');
    }), { numRuns: 500 });
  });

  it('pauses a video or clip on pauseAll and keeps its place, but stops and releases speech', () => {
    for (const s of FOREGROUND_RANK) {
      const granted = transition(initialArbiterState, { type: 'request', source: s });
      const paused = transition(granted.state, { type: 'pauseAll' });
      if (s === 'speech') { expect(paused.state.holder).toBeUndefined(); expect(paused.effects).toEqual([{ type: 'stop', grant: 1 }]); }
      else { expect(paused.state.holder).toEqual({ grant: 1, source: s, status: 'paused' }); expect(paused.effects).toEqual([{ type: 'pause', grant: 1 }]); }
    }
  });

  it('releases the holder on stopAll and then grants any source', () => {
    const granted = transition(initialArbiterState, { type: 'request', source: 'video' });
    const stopped = transition(granted.state, { type: 'stopAll' });
    expect(stopped.state.holder).toBeUndefined();
    expect(stopped.effects).toEqual([{ type: 'stop', grant: 1 }]);
    expect(transition(stopped.state, { type: 'request', source: 'speech' }).outcome?.granted).toBe(true);
  });

  // Feature: player-audio, Property 8: Mute is absorbing until unmute
  // Validates: Requirements 7.7, 7.8, 7.9, 12.8
  it('while muted refuses every request and resume, and unmuting starts nothing', () => {
    const notUnmute = event.filter((e) => !(e.type === 'mute' && !e.muted));
    fc.assert(fc.property(fc.array(event, { maxLength: 20 }), fc.array(notUnmute, { maxLength: 20 }), (prefix, whileMuted) => {
      const steps = runModel([...prefix, { type: 'mute', muted: true }, ...whileMuted, { type: 'mute', muted: false }]);
      const muteAt = prefix.length;
      for (const step of steps.slice(muteAt)) {
        expect([...step.live.values()]).not.toContain('playing');
        if (step.event.type === 'request' && step.before.muted) expect(step.outcome).toEqual({ granted: false, reason: 'muted' });
      }
      const unmute = steps.at(-1)!;
      expect(unmute.effects).toEqual([]);
      expect([...unmute.live.values()]).not.toContain('playing');
    }), { numRuns: 500 });
  });

  it('on mute pauses a playing video and stops any other source', () => {
    const video = transition(initialArbiterState, { type: 'request', source: 'video' });
    expect(transition(video.state, { type: 'mute', muted: true })).toMatchObject({ effects: [{ type: 'pause', grant: 1 }], state: { muted: true, holder: { status: 'paused' } } });
    for (const s of ['clip', 'sceneClip', 'speech'] as const) {
      const granted = transition(initialArbiterState, { type: 'request', source: s });
      expect(transition(granted.state, { type: 'mute', muted: true })).toMatchObject({ effects: [{ type: 'stop', grant: 1 }], state: { muted: true, holder: undefined } });
    }
  });

  describe('equal rank', () => {
    it('replaces a playing clip with the next clip, and stops the first', () => {
      const first = transition(initialArbiterState, { type: 'request', source: 'clip' });
      const second = transition(first.state, { type: 'request', source: 'clip' });
      expect(second.outcome).toEqual({ granted: true, grant: 2 });
      expect(second.effects).toEqual([{ type: 'stop', grant: 1 }]);
      expect(second.state.holder).toEqual({ grant: 2, source: 'clip', status: 'playing' });
    });

    it('replaces a paused clip with a new clip rather than resuming it', () => {
      const first = transition(initialArbiterState, { type: 'request', source: 'clip' });
      const paused = transition(first.state, { type: 'pauseAll' });
      const next = transition(paused.state, { type: 'request', source: 'clip' });
      expect(next.effects).toEqual([{ type: 'stop', grant: 1 }]);
      expect(next.state.holder).toEqual({ grant: 2, source: 'clip', status: 'playing' });
      expect(transition(next.state, { type: 'resume', grant: 1 }).resumed).toBe(false);
    });

    it('refuses speech over a paused clip, so a paused clip keeps the foreground until it is resumed or replaced', () => {
      const clip = transition(initialArbiterState, { type: 'request', source: 'clip' });
      const paused = transition(clip.state, { type: 'paused', grant: 1 });
      expect(transition(paused.state, { type: 'request', source: 'speech' }).outcome).toEqual({ granted: false, reason: 'outranked' });
      expect(transition(paused.state, { type: 'resume', grant: 1 })).toMatchObject({ resumed: true, state: { holder: { status: 'playing' } } });
    });

    it('lets a video replace a paused video and a second speech replace the first', () => {
      const video = transition(initialArbiterState, { type: 'request', source: 'video' });
      const paused = transition(video.state, { type: 'pauseAll' });
      expect(paused.state.holder).toMatchObject({ grant: 1, status: 'paused' });
      const nextVideo = transition(paused.state, { type: 'request', source: 'video' });
      expect(nextVideo.effects).toEqual([{ type: 'stop', grant: 1 }]);
      expect(nextVideo.state.holder).toEqual({ grant: 2, source: 'video', status: 'playing' });
      const speech = transition(initialArbiterState, { type: 'request', source: 'speech' });
      const nextSpeech = transition(speech.state, { type: 'request', source: 'speech' });
      expect(nextSpeech.effects).toEqual([{ type: 'stop', grant: 1 }]);
      expect(nextSpeech.state.holder).toEqual({ grant: 2, source: 'speech', status: 'playing' });
    });
  });

  it('ignores stale grants for paused, resume and release', () => {
    const first = transition(initialArbiterState, { type: 'request', source: 'clip' });
    const second = transition(first.state, { type: 'request', source: 'clip' });
    for (const e of [{ type: 'paused', grant: 1 }, { type: 'resume', grant: 1 }, { type: 'release', grant: 1 }] as const) expect(transition(second.state, e).state).toBe(second.state);
  });
});

describe('ForegroundArbiter store', () => {
  it('calls the holder\'s controls for the effects, and never calls a stopped source again', () => {
    const arbiter = new ForegroundArbiter();
    const speech = { pause: vi.fn(), stop: vi.fn() };
    const video = { pause: vi.fn(), stop: vi.fn() };
    expect(arbiter.request('speech', speech)).toEqual({ granted: true, grant: 1 });
    expect(arbiter.request('video', video)).toEqual({ granted: true, grant: 2 });
    expect(speech.stop).toHaveBeenCalledTimes(1);
    arbiter.pauseAll();
    expect(video.pause).toHaveBeenCalledTimes(1);
    arbiter.stopAll();
    arbiter.stopAll();
    arbiter.pauseAll();
    expect(video.stop).toHaveBeenCalledTimes(1);
    expect(speech.stop).toHaveBeenCalledTimes(1);
    expect(speech.pause).not.toHaveBeenCalled();
  });

  it('publishes snapshots only on change, for useSyncExternalStore', () => {
    const arbiter = new ForegroundArbiter();
    const listener = vi.fn();
    const unsubscribe = arbiter.subscribe(listener);
    const empty = arbiter.getSnapshot();
    arbiter.pauseAll();
    expect(listener).not.toHaveBeenCalled();
    expect(arbiter.getSnapshot()).toBe(empty);
    const { grant } = arbiter.request('clip', { pause: vi.fn(), stop: vi.fn() }) as { grant: number };
    expect(listener).toHaveBeenCalledTimes(1);
    expect(arbiter.getSnapshot().holder).toEqual({ grant, source: 'clip', status: 'playing' });
    expect(arbiter.resume(grant)).toBe(false);
    arbiter.paused(grant);
    expect(arbiter.resume(grant)).toBe(true);
    unsubscribe();
    arbiter.stopAll();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  describe('synchronous callbacks', () => {
    it('returns superseded, and stops the new source, when a listener calls stopAll as the grant is published', () => {
      const arbiter = new ForegroundArbiter();
      arbiter.subscribe(() => { if (arbiter.getSnapshot().holder) arbiter.stopAll(); });
      const control = { pause: vi.fn(), stop: vi.fn() };
      expect(arbiter.request('clip', control)).toEqual({ granted: false, reason: 'superseded' });
      expect(control.stop).toHaveBeenCalledTimes(1);
      expect(arbiter.getSnapshot().holder).toBeUndefined();
    });

    it('returns granted but paused, so the source holds without starting, when a listener calls pauseAll', () => {
      const arbiter = new ForegroundArbiter();
      let pauseOnce = true;
      arbiter.subscribe(() => { if (pauseOnce && arbiter.getSnapshot().holder?.status === 'playing') { pauseOnce = false; arbiter.pauseAll(); } });
      const control = { pause: vi.fn(), stop: vi.fn() };
      const outcome = arbiter.request('clip', control);
      expect(outcome).toEqual({ granted: true, grant: 1, paused: true });
      expect(control.pause).toHaveBeenCalledTimes(1);
      expect(arbiter.getSnapshot().holder).toEqual({ grant: 1, source: 'clip', status: 'paused' });
      expect(arbiter.resume(1)).toBe(true);
    });

    it('returns superseded for a clip and paused for a video when a listener mutes on the grant', () => {
      for (const [source, expected] of [['clip', { granted: false, reason: 'superseded' }], ['video', { granted: true, grant: 1, paused: true }]] as const) {
        const arbiter = new ForegroundArbiter();
        arbiter.subscribe(() => { if (!arbiter.getSnapshot().muted && arbiter.getSnapshot().holder) arbiter.setMuted(true); });
        expect(arbiter.request(source, { pause: vi.fn(), stop: vi.fn() })).toEqual(expected);
      }
    });

    it('returns superseded when the preempted source stops everything from inside its own stop', () => {
      const arbiter = new ForegroundArbiter();
      arbiter.request('speech', { pause: vi.fn(), stop: () => arbiter.stopAll() });
      const video = { pause: vi.fn(), stop: vi.fn() };
      expect(arbiter.request('video', video)).toEqual({ granted: false, reason: 'superseded' });
      expect(video.stop).toHaveBeenCalledTimes(1);
      expect(arbiter.getSnapshot().holder).toBeUndefined();
    });

    it('returns false from resume when a listener pauses the source again before it returns', () => {
      const arbiter = new ForegroundArbiter();
      const { grant } = arbiter.request('clip', { pause: vi.fn(), stop: vi.fn() }) as { grant: number };
      arbiter.paused(grant);
      arbiter.subscribe(() => { if (arbiter.getSnapshot().holder?.status === 'playing') arbiter.pauseAll(); });
      expect(arbiter.resume(grant)).toBe(false);
      expect(arbiter.getSnapshot().holder?.status).toBe('paused');
    });

    it('never reports permission to start for a grant that is not the playing holder, whatever the listener does', () => {
      const action = fc.constantFrom('none', 'stopAll', 'pauseAll', 'mute', 'request-video', 'request-speech');
      fc.assert(fc.property(fc.array(fc.tuple(fc.constantFrom<ForegroundSource>(...FOREGROUND_RANK), action), { minLength: 1, maxLength: 12 }), (script) => {
        const arbiter = new ForegroundArbiter();
        let reaction: string = 'none';
        let depth = 0;
        arbiter.subscribe(() => {
          if (depth > 0 || reaction === 'none') return;
          depth += 1;
          const r = reaction; reaction = 'none';
          if (r === 'stopAll') arbiter.stopAll();
          else if (r === 'pauseAll') arbiter.pauseAll();
          else if (r === 'mute') arbiter.setMuted(true);
          else arbiter.request(r === 'request-video' ? 'video' : 'speech', { pause: () => {}, stop: () => {} });
          depth -= 1;
        });
        for (const [s, r] of script) {
          reaction = r;
          const outcome = arbiter.request(s, { pause: () => {}, stop: () => {} });
          const holder = arbiter.getSnapshot().holder;
          if (outcome.granted && !outcome.paused) expect(holder).toEqual({ grant: outcome.grant, source: s, status: 'playing' });
          if (outcome.granted && outcome.paused) expect(holder).toMatchObject({ grant: outcome.grant, status: 'paused' });
          if (arbiter.getSnapshot().muted) arbiter.setMuted(false);
        }
      }), { numRuns: 300 });
    });

    it('stops the old clip before a listener starts its replacement, so a shared player keeps playing the new one', () => {
      const shared = { playing: false, pauseNarration() { this.playing = false; }, stop() { this.playing = false; } };
      const arbiter = new ForegroundArbiter();
      const first = arbiter.request('clip', narrationControl(shared));
      if (first.granted && !first.paused) shared.playing = true;
      let replaced = false;
      arbiter.subscribe(() => {
        if (replaced || arbiter.getSnapshot().holder) return;
        replaced = true;
        const next = arbiter.request('clip', narrationControl(shared));
        if (next.granted && !next.paused) shared.playing = true;
      });
      arbiter.stopAll();
      expect(arbiter.getSnapshot().holder).toEqual({ grant: 2, source: 'clip', status: 'playing' });
      expect(shared.playing).toBe(true);
    });

    it('delivers the pause before a listener resumes, stops or releases the same grant, so the source ends as the arbiter says', () => {
      const cases = [
        { reaction: 'resume', commands: ['pause'], source: 'playing', holder: 'playing' },
        { reaction: 'resume-then-pause', commands: ['pause', 'pause'], source: 'paused', holder: 'paused' },
        { reaction: 'stopAll', commands: ['pause', 'stop'], source: 'stopped', holder: undefined },
        { reaction: 'release', commands: ['pause'], source: 'stopped', holder: undefined },
      ] as const;
      for (const c of cases) {
        const arbiter = new ForegroundArbiter();
        const commands: string[] = [];
        let sourceStatus = 'stopped';
        const outcome = arbiter.request('video', {
          pause: () => { commands.push('pause'); sourceStatus = 'paused'; },
          stop: () => { commands.push('stop'); sourceStatus = 'stopped'; },
        });
        if (!outcome.granted) throw new Error('expected a grant');
        sourceStatus = 'playing';
        let reacted = false;
        arbiter.subscribe(() => {
          if (reacted || arbiter.getSnapshot().holder?.status !== 'paused') return;
          reacted = true;
          if (c.reaction === 'stopAll') arbiter.stopAll();
          else if (c.reaction === 'release') { sourceStatus = 'stopped'; arbiter.release(outcome.grant); }
          else {
            if (arbiter.resume(outcome.grant)) sourceStatus = 'playing';
            if (c.reaction === 'resume-then-pause') arbiter.pauseAll();
          }
        });
        arbiter.pauseAll();
        expect({ reaction: c.reaction, commands, source: sourceStatus, holder: arbiter.getSnapshot().holder?.status })
          .toEqual({ reaction: c.reaction, commands: [...c.commands], source: c.source, holder: c.holder });
      }
    });

    it('never pauses or stops a source after a later grant has been handed out to start, whatever the listener does', () => {
      const action = fc.constantFrom('none', 'request-video', 'request-clip', 'request-speech');
      const command = fc.constantFrom('request', 'stopAll', 'pauseAll', 'mute');
      fc.assert(fc.property(fc.array(fc.tuple(command, fc.constantFrom<ForegroundSource>(...FOREGROUND_RANK), action), { minLength: 1, maxLength: 12 }), (script) => {
        const arbiter = new ForegroundArbiter();
        let latestStarted = 0;
        const late: string[] = [];
        let reaction = 'none';
        const ask = (s: ForegroundSource): void => {
          let grant = 0;
          // grant stays 0 while its own request is still running: the source has not started, so a stop then is harmless.
          const check = (what: string) => () => { if (grant !== 0 && latestStarted > grant) late.push(`${what} ${grant} after ${latestStarted} started`); };
          const outcome = arbiter.request(s, { pause: check('pause'), stop: check('stop') });
          if (outcome.granted) { grant = outcome.grant; if (!outcome.paused) latestStarted = Math.max(latestStarted, grant); }
        };
        arbiter.subscribe(() => {
          if (reaction === 'none' || arbiter.getSnapshot().muted) return;
          const r = reaction; reaction = 'none';
          ask(r === 'request-video' ? 'video' : r === 'request-clip' ? 'clip' : 'speech');
        });
        for (const [c, s, r] of script) {
          reaction = r;
          if (c === 'request') ask(s); else if (c === 'stopAll') arbiter.stopAll(); else if (c === 'pauseAll') arbiter.pauseAll(); else arbiter.setMuted(true);
          reaction = 'none';
          if (arbiter.getSnapshot().muted) arbiter.setMuted(false);
        }
        expect(late).toEqual([]);
      }), { numRuns: 300 });
    });
  });

  it('does not publish a mute that changes nothing, so a subscriber mirroring mute does not loop', () => {
    const arbiter = new ForegroundArbiter();
    const listener = vi.fn(() => { if (arbiter.getSnapshot().muted) arbiter.setMuted(true); else arbiter.setMuted(false); });
    arbiter.subscribe(listener);
    arbiter.setMuted(false);
    expect(listener).not.toHaveBeenCalled();
    arbiter.setMuted(true);
    arbiter.setMuted(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('publishes frozen snapshots and starts every arbiter from a frozen seed', () => {
    expect(Object.isFrozen(initialArbiterState)).toBe(true);
    const arbiter = new ForegroundArbiter();
    expect(Object.isFrozen(arbiter.getSnapshot())).toBe(true);
    arbiter.request('clip', { pause: vi.fn(), stop: vi.fn() });
    const snapshot = arbiter.getSnapshot();
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.holder)).toBe(true);
    expect(() => { (snapshot as { muted: boolean }).muted = true; }).toThrow(TypeError);
  });

  it('still publishes the new state when a source control throws', () => {
    const arbiter = new ForegroundArbiter();
    arbiter.request('clip', { pause: vi.fn(), stop: () => { throw new Error('player gone'); } });
    expect(() => arbiter.stopAll()).toThrow('player gone');
    expect(arbiter.getSnapshot().holder).toBeUndefined();
    expect(arbiter.request('speech', { pause: vi.fn(), stop: vi.fn() })).toEqual({ granted: true, grant: 2 });
  });

  it('drives a NarrationPlayer through narrationControl: pause is pauseNarration, stop is stop', () => {
    const player = { pauseNarration: vi.fn(), stop: vi.fn() };
    const arbiter = new ForegroundArbiter();
    arbiter.request('clip', narrationControl(player));
    arbiter.pauseAll();
    expect(player.pauseNarration).toHaveBeenCalledTimes(1);
    arbiter.request('clip', { pause: vi.fn(), stop: vi.fn() });
    expect(player.stop).toHaveBeenCalledTimes(1);
  });
});
