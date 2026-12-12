import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NarrationPlayer, type NarrationLine, type VisibilitySource } from './NarrationPlayer';
import type { SpeechClip } from './SpeechVoice';
import type { Voice, VoiceEvents } from './Voice';

class FakeAudio {
  static all: FakeAudio[] = [];
  onplay: (() => void) | null = null;
  ontimeupdate: (() => void) | null = null;
  onpause: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  currentTime = 0;
  duration = Number.NaN;
  paused = true;
  play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  pause = vi.fn(() => { this.paused = true; });
  removeAttribute = vi.fn();
  load = vi.fn();
  constructor(public src: string) { FakeAudio.all.push(this); }
}

class FakeSpeech implements Voice<SpeechClip> {
  loads: { clip: SpeechClip; events: VoiceEvents }[] = [];
  play = vi.fn(() => Promise.resolve());
  stop = vi.fn();
  load(clip: SpeechClip, events: VoiceEvents) { this.loads.push({ clip, events }); }
  pause() {}
  resume() { return Promise.resolve(); }
  seek() {}
  positionMs = undefined;
  durationMs = undefined;
  paused = false;
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const line = (key: string, extra: Partial<NarrationLine> = {}): NarrationLine => ({ key, text: `text ${key}`, locale: 'en', audioUrl: `/${key}.mp3`, ...extra });
const current = () => FakeAudio.all[FakeAudio.all.length - 1]!;

beforeEach(() => {
  FakeAudio.all = [];
  vi.stubGlobal('Audio', FakeAudio);
  // No animation frames: elapsed time is read on `onplay` and `ontimeupdate` only.
  vi.stubGlobal('requestAnimationFrame', undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('pause and resume', () => {
  // Feature: read-to-me-pilot, Property 7: Pause then resume reuses the audio element
  // Validates: Requirements 5.2, 5.3
  it('reuses one audio element and resumes at the position it paused at', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.integer({ min: 0, max: 5000 }), { minLength: 1, maxLength: 6 }), async (advances) => {
      FakeAudio.all = [];
      const player = new NarrationPlayer({ speech: new FakeSpeech() });
      player.playLine(line('a'));
      const audio = current();
      audio.onplay?.();
      let position = 0;
      for (const advance of advances) {
        position += advance;
        audio.currentTime = position / 1000;
        player.pause();
        audio.onpause?.();
        const pausedAt = audio.currentTime;
        player.resume();
        await Promise.resolve();
        audio.onplay?.();
        expect(audio.currentTime).toBe(pausedAt);
        expect(player.getSnapshot().status).toBe('playing');
        expect(player.getSnapshot().elapsedMs).toBe(pausedAt * 1000);
      }
      expect(FakeAudio.all).toHaveLength(1);
      expect(audio.play).toHaveBeenCalledTimes(1 + advances.length);
      player.stop();
    }), { numRuns: 25 });
  });
});

describe('host state', () => {
  it('reports each state of a clip from start to end', async () => {
    const states: string[] = [];
    const player = new NarrationPlayer({ speech: new FakeSpeech(), onNarrationState: (state) => states.push(state) });
    player.playLine(line('a'));
    await flush();
    player.pause();
    player.resume();
    current().onended?.();
    expect(states).toEqual(['started', 'paused', 'resumed', 'ended']);
  });

  it('reports stopped when a blocked clip is stopped, so the Host sees started then stopped', async () => {
    const states: string[] = [];
    const player = new NarrationPlayer({ speech: new FakeSpeech(), onNarrationState: (state) => states.push(state) });
    vi.stubGlobal('Audio', class extends FakeAudio { constructor(src: string) { super(src); this.play = vi.fn(() => Promise.reject(new DOMException('no', 'NotAllowedError'))); } });
    player.playLine(line('a'));
    await flush();
    expect(player.getSnapshot().status).toBe('blocked');
    expect(states).toEqual(['started']);
    player.stop();
    expect(states).toEqual(['started', 'stopped']);
  });

  it('reports stopped when a playing clip is stopped, and nothing when stopped from idle', () => {
    const states: string[] = [];
    const player = new NarrationPlayer({ speech: new FakeSpeech(), onNarrationState: (state) => states.push(state) });
    player.stop();
    expect(states).toEqual([]);
    player.playLine(line('a'));
    player.stop();
    expect(states).toEqual(['started', 'stopped']);
  });
});

describe('a Host pause issued synchronously from the callback', () => {
  /** A Host that pauses the moment it hears `on`, before the player has started the audio. */
  function pausingHost(on: string) {
    const states: string[] = [];
    const ref: { player?: NarrationPlayer } = {};
    ref.player = new NarrationPlayer({ speech: new FakeSpeech(), onNarrationState: (state) => { states.push(state); if (state === on) ref.player!.pauseNarration(); } });
    return { player: ref.player, states };
  }

  it('never starts the clip when the Host pauses on started, and Resume then plays the same element', async () => {
    const { player, states } = pausingHost('started');
    player.playLine(line('a'));
    await flush();
    const audio = current();
    expect(audio.play).not.toHaveBeenCalled();
    expect(audio.paused).toBe(true);
    expect(player.getSnapshot().status).toBe('paused');
    expect(states).toEqual(['started', 'paused']);
    player.resume();
    await flush();
    expect(FakeAudio.all).toHaveLength(1);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(player.getSnapshot().status).toBe('playing');
  });

  it('never starts the clip when the Host pauses on resumed', async () => {
    const { player, states } = pausingHost('resumed');
    player.playLine(line('a'));
    await flush();
    const audio = current();
    player.pause();
    audio.play.mockClear();
    player.resume();
    await flush();
    expect(audio.play).not.toHaveBeenCalled();
    expect(audio.paused).toBe(true);
    expect(player.getSnapshot().status).toBe('paused');
    expect(states).toEqual(['started', 'paused', 'resumed', 'paused']);
  });

  it('never starts a blocked clip on retry when the Host pauses on started, and Resume then plays it', async () => {
    const states: string[] = [];
    let pauseOnStarted = false;
    const ref: { player?: NarrationPlayer } = {};
    ref.player = new NarrationPlayer({ speech: new FakeSpeech(), onNarrationState: (state) => { states.push(state); if (state === 'started' && pauseOnStarted) ref.player!.pauseNarration(); } });
    let attempts = 0;
    vi.stubGlobal('Audio', class extends FakeAudio {
      constructor(src: string) {
        super(src);
        this.play = vi.fn(() => { attempts += 1; if (attempts === 1) return Promise.reject(new DOMException('no', 'NotAllowedError')); this.paused = false; return Promise.resolve(); });
      }
    });
    ref.player.playLine(line('a'));
    await flush();
    expect(ref.player.getSnapshot().status).toBe('blocked');
    pauseOnStarted = true;
    ref.player.retry();
    await flush();
    const audio = current();
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.paused).toBe(true);
    expect(ref.player.getSnapshot().status).toBe('paused');
    expect(states).toEqual(['started', 'started', 'paused']);
    ref.player.resume();
    await flush();
    expect(FakeAudio.all).toHaveLength(1);
    expect(audio.play).toHaveBeenCalledTimes(2);
  });
});

describe('rejected play', () => {
  async function playRejected(reason: unknown) {
    const states: string[] = [];
    const player = new NarrationPlayer({ speechFallback: false, onNarrationState: (state) => states.push(state) });
    vi.stubGlobal('Audio', class extends FakeAudio { constructor(src: string) { super(src); this.play = vi.fn(() => Promise.reject(reason)); } });
    player.playLine(line('a'));
    await flush();
    return { player, states };
  }

  it('blocks on NotAllowedError without reporting failed', async () => {
    const { player, states } = await playRejected(new DOMException('no', 'NotAllowedError'));
    expect(player.getSnapshot().status).toBe('blocked');
    expect(states).toEqual(['started']);
  });

  it.each([new DOMException('x', 'NotSupportedError'), new Error('x')])('fails on any other rejection (%s)', async (reason) => {
    const { player, states } = await playRejected(reason);
    expect(player.getSnapshot().status).toBe('failed');
    expect(states).toEqual(['started', 'failed']);
  });
});

describe('speech fallback', () => {
  const blockedAudio = () => vi.stubGlobal('Audio', class extends FakeAudio {
    constructor(src: string) { super(src); this.play = vi.fn(() => Promise.reject(new DOMException('no', 'NotAllowedError'))); }
  });

  it('does not speak a blocked clip: it offers Play instead (requirement 8.4)', async () => {
    blockedAudio();
    const speech = new FakeSpeech();
    const player = new NarrationPlayer({ speech });
    player.playLine(line('a'));
    await flush();
    expect(speech.loads).toHaveLength(0);
    expect(player.getSnapshot().status).toBe('blocked');
  });

  it('speaks a clip that fails once when the fallback is switched on', () => {
    const speech = new FakeSpeech();
    const player = new NarrationPlayer({ speech, speechFallback: true });
    player.playLine(line('a'));
    current().onerror?.();
    current().onerror?.();
    expect(speech.loads).toHaveLength(1);
    expect(speech.loads[0]!.clip.text).toBe('text a');
  });

  it('does not speak a blocked or failed clip when the fallback is off', async () => {
    blockedAudio();
    const speech = new FakeSpeech();
    const player = new NarrationPlayer({ speech, speechFallback: false });
    player.playLine(line('a'));
    await flush();
    player.playLine(line('b'));
    current().onerror?.();
    expect(speech.loads).toHaveLength(0);
  });
});

describe('snapshot', () => {
  it('stays the same object between frames when nothing changed', () => {
    const player = new NarrationPlayer({ speech: new FakeSpeech() });
    player.playLine(line('a'));
    const audio = current();
    audio.currentTime = 1;
    audio.onplay?.();
    const first = player.getSnapshot();
    const listener = vi.fn();
    player.subscribe(listener);
    audio.ontimeupdate?.();
    audio.ontimeupdate?.();
    expect(player.getSnapshot()).toBe(first);
    expect(listener).not.toHaveBeenCalled();
    audio.currentTime = 2;
    audio.ontimeupdate?.();
    expect(player.getSnapshot()).not.toBe(first);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps durationMs through pause and end', () => {
    const player = new NarrationPlayer({ speech: new FakeSpeech() });
    player.playLine(line('a'));
    const audio = current();
    audio.duration = 12;
    audio.onplay?.();
    expect(player.getSnapshot().durationMs).toBe(12000);
    player.pause();
    expect(player.getSnapshot()).toMatchObject({ status: 'paused', durationMs: 12000 });
    player.resume();
    audio.onended?.();
    expect(player.getSnapshot()).toMatchObject({ status: 'ended', durationMs: 12000 });
  });
});

describe('stop', () => {
  it('pauses the element, clears its handlers and releases src', () => {
    const player = new NarrationPlayer({ speech: new FakeSpeech() });
    player.playLine(line('a'));
    const audio = current();
    player.stop();
    expect(audio.pause).toHaveBeenCalled();
    expect([audio.onplay, audio.ontimeupdate, audio.onpause, audio.onended, audio.onerror]).toEqual([null, null, null, null, null]);
    expect(audio.removeAttribute).toHaveBeenCalledWith('src');
    expect(audio.load).toHaveBeenCalled();
    expect(player.getSnapshot().status).toBe('idle');
  });
});

describe('late callbacks', () => {
  it('ignores a clip callback from a previous line', () => {
    const player = new NarrationPlayer({ speech: new FakeSpeech() });
    const firstEnded = vi.fn();
    player.playLine(line('a', { onEnded: firstEnded }));
    const lateEnded = current().onended!;
    const latePause = current().onpause!;
    player.playLine(line('b'));
    lateEnded();
    latePause();
    expect(firstEnded).not.toHaveBeenCalled();
    expect(player.getSnapshot()).toMatchObject({ key: 'b', status: 'playing' });
  });

  it('ignores a speech end from a previous line', () => {
    const speech = new FakeSpeech();
    const player = new NarrationPlayer({ speech });
    const firstEnded = vi.fn();
    player.playLine(line('a', { audioUrl: undefined, onEnded: firstEnded }));
    const late = speech.loads[0]!.events;
    player.playLine(line('b', { audioUrl: undefined }));
    late.onEnded?.();
    late.onError?.();
    expect(firstEnded).not.toHaveBeenCalled();
    expect(player.getSnapshot()).toMatchObject({ key: 'b', status: 'speaking' });
  });
});
describe('review fixes', () => {
  it('keeps paused when the pending play() is aborted by the Player\'s own pause', async () => {
    const rejects: ((reason: unknown) => void)[] = [];
    vi.stubGlobal('Audio', class extends FakeAudio {
      constructor(src: string) { super(src); this.play = vi.fn(() => new Promise<void>((_, reject) => { rejects.push(reject); })); }
    });
    const states: string[] = [];
    const speech = new FakeSpeech();
    const player = new NarrationPlayer({ speech, onNarrationState: (state) => states.push(state) });
    player.playLine(line('a'));
    const audio = current();
    player.pause();
    rejects[0]!(new DOMException('interrupted', 'AbortError'));
    await flush();
    expect(player.getSnapshot().status).toBe('paused');
    expect(states).toEqual(['started', 'paused']);
    expect(speech.loads).toHaveLength(0);
    player.resume();
    expect(FakeAudio.all).toHaveLength(1);
    expect(current()).toBe(audio);
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(player.getSnapshot().status).toBe('playing');
  });
  it('still fails when the live play() rejects with NotSupportedError', async () => {
    vi.stubGlobal('Audio', class extends FakeAudio {
      constructor(src: string) { super(src); this.play = vi.fn(() => Promise.reject(new DOMException('x', 'NotSupportedError'))); }
    });
    const player = new NarrationPlayer({ speech: new FakeSpeech(), speechFallback: false });
    player.playLine(line('a'));
    await flush();
    expect(player.getSnapshot().status).toBe('failed');
  });
  it('plays the held clip when a word seeks a blocked clip, with no speech', async () => {
    vi.stubGlobal('Audio', class extends FakeAudio {
      constructor(src: string) { super(src); this.play = vi.fn(() => Promise.reject(new DOMException('no', 'NotAllowedError'))); }
    });
    const speech = new FakeSpeech();
    const player = new NarrationPlayer({ speech });
    player.playLine(line('a'));
    await flush();
    expect(player.getSnapshot().status).toBe('blocked');
    current().play = vi.fn(() => { current().paused = false; return Promise.resolve(); });
    player.seek(500);
    expect(player.getSnapshot().status).toBe('playing');
    expect(speech.loads).toHaveLength(0);
  });
});

describe('auto-advance gate: what NarrationPlayer reports', () => {
  const rejectingAudio = (reason: unknown) => vi.stubGlobal('Audio', class extends FakeAudio {
    constructor(src: string) { super(src); this.play = vi.fn(() => Promise.reject(reason)); }
  });

  // Property 6 (machine level): only a clip that actually ends reports a recorded end. Requirements 7.2, 7.3, 7.4.
  it.each([
    ['a blocked clip', () => rejectingAudio(new DOMException('no', 'NotAllowedError'))],
    ['a clip rejected with another DOMException', () => rejectingAudio(new DOMException('x', 'NotSupportedError'))],
    ['a clip rejected with a plain Error', () => rejectingAudio(new Error('x'))],
  ])('never reports a recorded end for %s', async (_name, arrange) => {
    arrange();
    const speech = new FakeSpeech();
    const onEnded = vi.fn();
    const player = new NarrationPlayer({ speech });
    player.playLine(line('a', { onEnded }));
    await flush();
    expect(onEnded).not.toHaveBeenCalled();
    expect(speech.loads).toHaveLength(0);
  });

  it('never reports a recorded end for a clip that errors, and does not speak it', () => {
    const speech = new FakeSpeech();
    const onEnded = vi.fn();
    const player = new NarrationPlayer({ speech });
    player.playLine(line('a', { onEnded }));
    current().onerror?.();
    expect(player.getSnapshot().status).toBe('failed');
    expect(onEnded).not.toHaveBeenCalled();
    expect(speech.loads).toHaveLength(0);
  });

  it('reports a spoken line as a speech end, never a recorded one', () => {
    const speech = new FakeSpeech();
    const onEnded = vi.fn();
    const player = new NarrationPlayer({ speech });
    player.playLine(line('a', { audioUrl: undefined, onEnded }));
    speech.loads[0]!.events.onEnded?.();
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(onEnded).toHaveBeenCalledWith('speech');
  });
});

describe('interruptions', () => {
  it('goes to paused and reports paused when the element pauses without being asked', () => {
    const states: string[] = [];
    const player = new NarrationPlayer({ speech: new FakeSpeech(), onNarrationState: (state) => states.push(state) });
    player.playLine(line('a'));
    const audio = current();
    audio.onplay?.();
    audio.paused = true;
    audio.onpause?.();
    expect(player.getSnapshot().status).toBe('paused');
    expect(states).toEqual(['started', 'paused']);
  });

  it('goes to ended, not paused, and reports no paused state when the element pauses at the natural end', () => {
    const states: string[] = [];
    const onEnded = vi.fn();
    const player = new NarrationPlayer({ speech: new FakeSpeech(), onNarrationState: (state) => states.push(state) });
    player.playLine(line('a', { onEnded }));
    const audio = current() as FakeAudio & { ended: boolean };
    audio.onplay?.();
    audio.ended = true;
    audio.paused = true;
    audio.onpause?.();
    expect(player.getSnapshot().status).toBe('playing');
    audio.onended?.();
    expect(player.getSnapshot().status).toBe('ended');
    expect(states).toEqual(['started', 'ended']);
    expect(onEnded).toHaveBeenCalledWith('recorded');
  });
});

describe('visibility', () => {
  function fakeDocument() {
    const listeners = new Set<() => void>();
    const doc = {
      visibilityState: 'visible' as DocumentVisibilityState,
      addEventListener: vi.fn((_type: string, listener: () => void) => { listeners.add(listener); }),
      removeEventListener: vi.fn((_type: string, listener: () => void) => { listeners.delete(listener); }),
    };
    const show = (state: DocumentVisibilityState) => { doc.visibilityState = state; [...listeners].forEach((listener) => listener()); };
    return { doc, listeners, show, source: doc as unknown as VisibilitySource };
  }

  it('pauses a playing clip when the tab becomes hidden', () => {
    const states: string[] = [];
    const { show, source } = fakeDocument();
    const player = new NarrationPlayer({ speech: new FakeSpeech(), document: source, onNarrationState: (state) => states.push(state) });
    player.playLine(line('a'));
    const audio = current();
    audio.onplay?.();
    show('hidden');
    audio.onpause?.();
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(player.getSnapshot().status).toBe('paused');
    expect(states).toEqual(['started', 'paused']);
  });

  it('does not resume when the tab becomes visible again', () => {
    const { show, source } = fakeDocument();
    const player = new NarrationPlayer({ speech: new FakeSpeech(), document: source });
    player.playLine(line('a'));
    const audio = current();
    audio.onplay?.();
    show('hidden');
    audio.onpause?.();
    show('visible');
    expect(player.getSnapshot().status).toBe('paused');
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it('listens once per player and removes the same listener on stop', () => {
    const { doc, listeners, source } = fakeDocument();
    const player = new NarrationPlayer({ speech: new FakeSpeech(), document: source });
    player.playLine(line('a'));
    player.playLine(line('b'));
    expect(listeners.size).toBe(1);
    const added = doc.addEventListener.mock.calls.at(-1)![1];
    player.stop();
    expect(doc.addEventListener).toHaveBeenCalledWith('visibilitychange', added);
    expect(doc.removeEventListener).toHaveBeenLastCalledWith('visibilitychange', added);
    expect(listeners.size).toBe(0);
  });
});
describe('review findings', () => {
  it('does not play a clip that starts while the tab is hidden, and Resume plays the same element', async () => {
    const states: string[] = [];
    const ended = vi.fn();
    const source = { visibilityState: 'hidden', addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as VisibilitySource;
    const player = new NarrationPlayer({ speech: new FakeSpeech(), document: source, onNarrationState: (state) => states.push(state) });
    player.playLine(line('a', { onEnded: ended }));
    await flush();
    const audio = current();
    expect(audio.play).not.toHaveBeenCalled();
    expect(player.getSnapshot().status).toBe('paused');
    expect(ended).not.toHaveBeenCalled();
    player.resume();
    await flush();
    expect(FakeAudio.all).toHaveLength(1);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(player.getSnapshot().status).toBe('playing');
    expect(states).toEqual(['started', 'paused', 'resumed']);
  });
  it('ignores a queued pause event after a seek restarted the clip', async () => {
    const states: string[] = [];
    const player = new NarrationPlayer({ speech: new FakeSpeech(), onNarrationState: (state) => states.push(state) });
    player.playLine(line('a'));
    await flush();
    const audio = current();
    audio.onplay?.();
    audio.paused = true; // external pause: the flag is set before its event is delivered
    player.seek(1000); // restarts the same clip
    await flush();
    expect(audio.paused).toBe(false);
    audio.onpause?.(); // the queued pause event arrives late
    expect(player.getSnapshot().status).toBe('playing');
    expect(states).not.toContain('paused');
  });
});
