import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { defineMystiraPlayer, type MystiraPlayerElement } from './mystira-player';
import type { Engine, Step } from '../engine/types';

defineMystiraPlayer();

// Read to Me pilot, task 8.1 (Element side). Observable behaviour only: the events a Host hears and what is still playing.

/** A clip that tracks whether it is playing. `paused` starts true and `play()` clears it, like an HTMLAudioElement. */
class FakeAudio {
  static all: FakeAudio[] = [];
  currentTime = 0;
  duration = Number.NaN;
  paused = true;
  ended = false;
  onplay?: () => void;
  onpause?: () => void;
  onended?: () => void;
  onerror?: () => void;
  ontimeupdate?: () => void;
  play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  pause = vi.fn(() => { this.paused = true; });
  constructor(public src: string) { FakeAudio.all.push(this); }
  get playing() { return !this.paused; }
  /** The clip reaches its natural end: the browser fires `pause` (with `ended` set), then `ended`. */
  finish() { this.ended = true; this.paused = true; this.onpause?.(); this.onended?.(); }
}

const TEXT = 'Fire, fire!';
const CLIP_URL = '/clips/en.mp3';
const step: Step = {
  sessionId: 'session-1', version: '1', ageGroupId: '6-9', players: [],
  node: {
    type: 'scene', id: 'door', title: 'The door', media: {}, characters: [], speakers: [],
    lines: [{ speakerId: 'ghost', text: TEXT, audioUrl: CLIP_URL }], overlays: [], interaction: { type: 'continue' }, exitAllowed: false,
  },
};
const startRequest = { activityId: 'lesson', players: [] };
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); });
const buttonNamed = (element: MystiraPlayerElement, name: string) => Array.from(element.shadowRoot!.querySelectorAll('button')).find((item) => item.textContent === name);

function makeElement(): MystiraPlayerElement {
  const element = document.createElement('mystira-player') as MystiraPlayerElement;
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn().mockResolvedValue(step), respond: vi.fn() };
  element.engine = engine;
  return element;
}
/** Records every `mp-narration` event the Host hears on `target`. */
function listen(target: EventTarget, onEvent?: (event: CustomEvent) => void) {
  const events: CustomEvent[] = [];
  target.addEventListener('mp-narration', (event) => { events.push(event as CustomEvent); onEvent?.(event as CustomEvent); });
  return { events, states: () => events.map((event) => event.detail.state as string) };
}

beforeEach(() => {
  FakeAudio.all = [];
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { hasBeenActive: true } });
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'userActivation');
});

describe('Read to Me acceptance: <mystira-player> narration events', () => {
  // 15. Requirements 8.6 and 8.7
  it('8.6, 8.7: emits started, paused, resumed and ended, each with exactly {sessionId, nodeId, state} and no text or URL', async () => {
    const host = document.createElement('div');
    const heard = listen(host);
    const element = makeElement();
    host.append(element);
    document.body.append(host);
    element.start(startRequest);
    await settle();
    act(() => { element.pauseNarration(); });
    await act(async () => { buttonNamed(element, 'Resume')!.click(); });
    act(() => { FakeAudio.all[0]!.finish(); });
    expect(heard.states()).toEqual(['started', 'paused', 'resumed', 'ended']);
    for (const event of heard.events) {
      expect(event.bubbles).toBe(true);
      expect(event.composed).toBe(true);
      expect(event.detail).toEqual({ sessionId: 'session-1', nodeId: 'door', state: event.detail.state });
      expect(Object.keys(event.detail).sort()).toEqual(['nodeId', 'sessionId', 'state']);
      expect(JSON.stringify(event.detail)).not.toContain(TEXT);
      expect(JSON.stringify(event.detail)).not.toContain(CLIP_URL);
    }
    expect(FakeAudio.all).toHaveLength(1);
  });

  // 10, element variant. Requirements 6.4 and 8.6
  it('6.4, 8.6: an mp-narration listener calling pauseNarration() synchronously on started leaves the clip unplayed, shows Resume, and Resume plays the same element', async () => {
    const element = makeElement();
    let armed = true;
    const heard = listen(element, (event) => {
      if (armed && event.detail.state === 'started') { armed = false; element.pauseNarration(); }
    });
    document.body.append(element);
    element.start(startRequest);
    await settle();
    expect(FakeAudio.all).toHaveLength(1);
    const clip = FakeAudio.all[0]!;
    expect(clip.play).not.toHaveBeenCalled();
    expect(clip.playing).toBe(false);
    expect(heard.states()).toEqual(['started', 'paused']);
    expect(buttonNamed(element, 'Resume')).toBeDefined();
    await act(async () => { buttonNamed(element, 'Resume')!.click(); });
    expect(clip.play).toHaveBeenCalledTimes(1);
    expect(clip.playing).toBe(true);
    expect(FakeAudio.all).toHaveLength(1);
    expect(heard.states()).toEqual(['started', 'paused', 'resumed']);
  });

  it('6.4, 8.6: an mp-narration listener calling pauseNarration() synchronously on resumed keeps the clip paused, and the next Resume plays it', async () => {
    const element = makeElement();
    let armed = false;
    const heard = listen(element, (event) => {
      if (armed && event.detail.state === 'resumed') { armed = false; element.pauseNarration(); }
    });
    document.body.append(element);
    element.start(startRequest);
    await settle();
    const clip = FakeAudio.all[0]!;
    act(() => { element.pauseNarration(); });
    armed = true;
    await act(async () => { buttonNamed(element, 'Resume')!.click(); });
    expect(heard.states()).toEqual(['started', 'paused', 'resumed', 'paused']);
    expect(clip.play).toHaveBeenCalledTimes(1);
    expect(clip.playing).toBe(false);
    expect(buttonNamed(element, 'Resume')).toBeDefined();
    await act(async () => { buttonNamed(element, 'Resume')!.click(); });
    expect(clip.play).toHaveBeenCalledTimes(2);
    expect(FakeAudio.all).toHaveLength(1);
  });

  // 16. Requirements 6.5 and 8.11
  it('6.5: removing the element stops the playing clip, and the Host hears stopped', async () => {
    const element = makeElement();
    const heard = listen(element);
    document.body.append(element);
    element.start(startRequest);
    await settle();
    const clip = FakeAudio.all[0]!;
    expect(clip.playing).toBe(true);
    element.remove();
    expect(clip.playing).toBe(false);
    expect(heard.states()).toEqual(['started', 'stopped']);
  });

  it('8.11: mounting again after an unmount leaves the earlier clip stopped while the new clip plays', async () => {
    const element = makeElement();
    document.body.append(element);
    element.start(startRequest);
    await settle();
    const earlier = FakeAudio.all[0]!;
    element.remove();
    document.body.append(element);
    element.start(startRequest);
    await settle();
    expect(FakeAudio.all).toHaveLength(2);
    const later = FakeAudio.all[1]!;
    expect(earlier.playing).toBe(false);
    expect(later.playing).toBe(true);
    element.remove();
    expect(earlier.playing).toBe(false);
    expect(later.playing).toBe(false);
  });
});
