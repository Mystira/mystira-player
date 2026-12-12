import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { hostNarrationState, idleState, transition, type NarrationEvent, type NarrationMachineState } from './narrationMachine';

const declaredStatuses = ['idle', 'playing', 'paused', 'ended', 'blocked', 'failed', 'speaking'];

const eventArb: fc.Arbitrary<NarrationEvent> = fc.oneof(
  fc.constantFrom('a', 'b').map((key): NarrationEvent => ({ type: 'play', key })),
  fc.constantFrom<NarrationEvent>({ type: 'pause' }, { type: 'resume' }, { type: 'mediaPaused' }, { type: 'ended' }, { type: 'error' }, { type: 'stop' }, { type: 'speechEnded' }, { type: 'speechFailed' }),
  fc.boolean().map((mediaPaused): NarrationEvent => ({ type: 'seek', mediaPaused })),
  fc.constantFrom('NotAllowedError', 'AbortError', undefined).map((name): NarrationEvent => ({ type: 'rejected', name })),
  fc.constantFrom('a', 'b').map((key): NarrationEvent => ({ type: 'speechStarted', key })),
);

const walk = (events: NarrationEvent[]) => events.reduce((state, event) => transition(state, event), idleState);

/** Independent statement of when an event has no effect, written from the event documentation, not from `transition`. */
function doesNotApply(state: NarrationMachineState, event: NarrationEvent): boolean {
  switch (event.type) {
    case 'pause': return state.status !== 'playing';
    case 'resume': return state.status !== 'paused';
    case 'mediaPaused': return state.status !== 'playing';
    case 'ended': return state.status !== 'playing' && state.status !== 'paused';
    case 'stop': return state.status === 'idle';
    case 'speechEnded':
    case 'speechFailed': return state.status !== 'speaking';
    case 'rejected': return state.status !== 'playing';
    default: return false;
  }
}

describe('narrationMachine properties', () => {
  it('returns the same state object for an event that does not apply', () => {
    fc.assert(fc.property(fc.array(eventArb, { maxLength: 12 }), eventArb, (history, event) => {
      const state = walk(history);
      fc.pre(doesNotApply(state, event));
      expect(transition(state, event)).toBe(state);
    }), { numRuns: 200 });
  });

  it('never reaches a state outside the declared set', () => {
    fc.assert(fc.property(fc.array(eventArb, { maxLength: 30 }), (events) => {
      let state: NarrationMachineState = idleState;
      for (const event of events) {
        state = transition(state, event);
        expect(declaredStatuses).toContain(state.status);
        if (state.status === 'speaking') expect(state.source).toBe('speech');
        if (state.status !== 'idle' && state.status !== 'speaking' && state.status !== 'ended' && state.status !== 'failed') expect(state.source).toBe('recorded');
      }
    }), { numRuns: 200 });
  });
});

describe('hostNarrationState', () => {
  const host = (previous: NarrationMachineState, event: NarrationEvent) => hostNarrationState(previous, event, transition(previous, event));
  const playing = transition(idleState, { type: 'play', key: 'a' });
  const paused = transition(playing, { type: 'pause' });

  it('reports started when a clip starts', () => {
    expect(host(idleState, { type: 'play', key: 'a' })).toBe('started');
  });

  it('reports paused when a playing clip is paused', () => {
    expect(host(playing, { type: 'pause' })).toBe('paused');
  });

  it('reports resumed when a paused clip resumes', () => {
    expect(host(paused, { type: 'resume' })).toBe('resumed');
  });

  it('reports ended when a clip ends', () => {
    expect(host(playing, { type: 'ended' })).toBe('ended');
  });

  it('reports stopped when a playing or paused clip is stopped', () => {
    expect(host(playing, { type: 'stop' })).toBe('stopped');
    expect(host(paused, { type: 'stop' })).toBe('stopped');
  });

  it('reports stopped when a blocked clip is stopped, so a ducked Host restores its music', () => {
    const blocked = transition(playing, { type: 'rejected', name: 'NotAllowedError' });
    expect(host(blocked, { type: 'stop' })).toBe('stopped');
  });

  it('reports failed when the element errors', () => {
    expect(host(playing, { type: 'error' })).toBe('failed');
  });

  it('emits nothing for stop from idle', () => {
    expect(host(idleState, { type: 'stop' })).toBeUndefined();
  });

  it('emits nothing for an event that does not change the state', () => {
    expect(host(playing, { type: 'resume' })).toBeUndefined();
  });
});

describe('rejected play', () => {
  const playing = transition(idleState, { type: 'play', key: 'a' });
  const outcome = (name: string | undefined) => {
    const next = transition(playing, { type: 'rejected', name });
    return { next, host: hostNarrationState(playing, { type: 'rejected', name }, next) };
  };

  it('leads NotAllowedError to blocked with no failed state', () => {
    const { next, host } = outcome('NotAllowedError');
    expect(next.status).toBe('blocked');
    expect(host).toBeUndefined();
  });

  it.each(['AbortError', 'NotSupportedError', undefined])('leads %s to failed', (name) => {
    const { next, host } = outcome(name);
    expect(next.status).toBe('failed');
    expect(host).toBe('failed');
  });
});

describe('events that must not end or revive a clip', () => {
  const playing = transition(idleState, { type: 'play', key: 'a' });
  const blocked = transition(playing, { type: 'rejected', name: 'NotAllowedError' });
  const failed = transition(playing, { type: 'rejected', name: undefined });

  it.each([['blocked', blocked], ['failed', failed]])('ignores a clip end while %s', (_name, state) => {
    expect(transition(state, { type: 'ended' })).toBe(state);
  });

  it('returns a blocked clip to blocked, not ended, when the speech standing in for it ends', () => {
    const speaking = transition(blocked, { type: 'speechStarted', key: 'a' });
    expect(transition(speaking, { type: 'speechEnded' })).toMatchObject({ status: 'blocked', source: 'recorded' });
  });

  it('turns an external pause into paused and reports paused', () => {
    const next = transition(playing, { type: 'mediaPaused' });
    expect(next.status).toBe('paused');
    expect(hostNarrationState(playing, { type: 'mediaPaused' }, next)).toBe('paused');
  });

  it('ignores an external pause once the clip has ended', () => {
    const ended = transition(playing, { type: 'ended' });
    expect(transition(ended, { type: 'mediaPaused' })).toBe(ended);
  });
});
