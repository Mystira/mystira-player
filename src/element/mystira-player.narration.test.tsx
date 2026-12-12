import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, waitFor } from '@testing-library/react';
import fc from 'fast-check';
import { defineMystiraPlayer, type MystiraPlayerElement } from './mystira-player';
import type { Engine, Step } from '../engine/types';

defineMystiraPlayer();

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
  /** The clip reaches its natural end: the browser fires `pause` (with `ended` set) and then `ended`. */
  finish() { this.ended = true; this.paused = true; this.onpause?.(); this.onended?.(); }
}

let frames: Map<number, FrameRequestCallback>;
let frameId: number;

const line = (text: string, audioUrl?: string) => ({ speakerId: 'ghost', text, ...(audioUrl ? { audioUrl } : {}) });
function stepWith(lines: ReturnType<typeof line>[]): Step {
  return {
    sessionId: 'session-1', version: '1', ageGroupId: '6-9', players: [],
    node: { type: 'scene', id: 'door', title: 'The door', media: {}, characters: [], speakers: [], lines, overlays: [], interaction: { type: 'continue' }, exitAllowed: false },
  };
}
const engineFor = (step: Step): Engine => ({ startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn().mockResolvedValue(step), respond: vi.fn() });
const recorded = stepWith([line('Fire, fire!', '/clips/en.mp3')]);

function setActivation(hasBeenActive: boolean) {
  Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { hasBeenActive } });
}
function makeElement(step: Step = recorded): MystiraPlayerElement {
  const element = document.createElement('mystira-player') as MystiraPlayerElement;
  element.engine = engineFor(step);
  return element;
}
const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); });
const startRequest = { activityId: 'lesson', players: [] };
const buttonNamed = (element: MystiraPlayerElement, name: string) => Array.from(element.shadowRoot!.querySelectorAll('button')).find((button) => button.textContent === name);

beforeEach(() => {
  FakeAudio.all = [];
  frames = new Map();
  frameId = 1;
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(frameId, callback); return frameId++; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  setActivation(true);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'userActivation');
});

describe('mystira-player narration host API', () => {
  // Property 8: Mount cycles leave no playing audio. Validates: Requirements 6.5, 8.11
  it('leaves no audio from an unmounted element playing across mount, start, unmount and remount', async () => {
    const actions = fc.array(fc.constantFrom('mount', 'start', 'unmount', 'remount'), { maxLength: 8 });
    await fc.assert(fc.asyncProperty(actions, async (sequence) => {
      FakeAudio.all = [];
      document.body.replaceChildren();
      const element = makeElement();
      let mountedAt: number | undefined;
      const earlier: FakeAudio[][] = [];
      const unmount = () => {
        if (mountedAt === undefined) return;
        element.remove();
        earlier.push(FakeAudio.all.slice(mountedAt));
        mountedAt = undefined;
      };
      const mount = () => { if (mountedAt === undefined) { document.body.append(element); mountedAt = FakeAudio.all.length; } };
      for (const action of sequence) {
        if (action === 'mount') mount();
        else if (action === 'start') { if (mountedAt !== undefined) { element.start(startRequest); await settle(); } }
        else if (action === 'unmount') unmount();
        else { unmount(); mount(); }
        for (const clips of earlier) for (const clip of clips) expect(clip.playing).toBe(false);
      }
    }), { numRuns: 25 });
  });

  it('emits started, paused, resumed and ended as bubbling composed events with state-only details', async () => {
    const host = document.createElement('div');
    const events: CustomEvent[] = [];
    host.addEventListener('mp-narration', (event) => events.push(event as CustomEvent));
    const element = makeElement();
    host.append(element);
    document.body.append(host);
    element.start(startRequest);
    await settle();
    expect(FakeAudio.all).toHaveLength(1);
    act(() => { element.pauseNarration(); });
    await act(async () => { buttonNamed(element, 'Resume')!.click(); });
    act(() => { FakeAudio.all[0]!.finish(); });
    expect(events.map((event) => event.detail.state)).toEqual(['started', 'paused', 'resumed', 'ended']);
    for (const event of events) {
      expect(event.bubbles).toBe(true);
      expect(event.composed).toBe(true);
      expect(Object.keys(event.detail).sort()).toEqual(['nodeId', 'sessionId', 'state']);
      expect(event.detail).toMatchObject({ sessionId: 'session-1', nodeId: 'door' });
      for (const value of Object.values(event.detail)) {
        expect(value).not.toContain('Fire, fire!');
        expect(value).not.toContain('/clips/en.mp3');
      }
    }
  });

  it('keeps the clip paused and offers Resume when a listener calls pauseNarration() synchronously on started', async () => {
    const element = makeElement();
    const states: string[] = [];
    element.addEventListener('mp-narration', (event) => {
      states.push((event as CustomEvent).detail.state);
      if ((event as CustomEvent).detail.state === 'started') element.pauseNarration();
    });
    document.body.append(element);
    element.start(startRequest);
    await settle();
    expect(FakeAudio.all).toHaveLength(1);
    expect(FakeAudio.all[0]!.play).not.toHaveBeenCalled();
    expect(FakeAudio.all[0]!.playing).toBe(false);
    expect(states).toEqual(['started', 'paused']);
    expect(buttonNamed(element, 'Resume')).toBeDefined();
  });

  it('pauseNarration is safe before the element is mounted', () => {
    const element = makeElement();
    const events: Event[] = [];
    element.addEventListener('mp-narration', (event) => events.push(event));
    expect(() => element.pauseNarration()).not.toThrow();
    expect(FakeAudio.all).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it('pauseNarration is safe while mounted and idle', async () => {
    const element = makeElement();
    const events: Event[] = [];
    element.addEventListener('mp-narration', (event) => events.push(event));
    document.body.append(element);
    await settle();
    expect(() => element.pauseNarration()).not.toThrow();
    expect(FakeAudio.all).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it('pauseNarration is safe after the element is removed', async () => {
    const element = makeElement();
    document.body.append(element);
    element.start(startRequest);
    await settle();
    element.remove();
    const events: Event[] = [];
    element.addEventListener('mp-narration', (event) => events.push(event));
    const clips = FakeAudio.all.length;
    expect(() => element.pauseNarration()).not.toThrow();
    expect(FakeAudio.all).toHaveLength(clips);
    expect(FakeAudio.all.every((clip) => !clip.playing)).toBe(true);
    expect(events).toHaveLength(0);
  });

  it('pauseNarration stops browser speech for a line with no clip and emits no mp-narration event', async () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    vi.stubGlobal('speechSynthesis', { speak, cancel });
    vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; pitch = 1; rate = 1; onend?: () => void; onerror?: () => void; constructor(public text: string) {} });
    const element = makeElement(stepWith([line('Fire, fire!')]));
    const events: Event[] = [];
    element.addEventListener('mp-narration', (event) => events.push(event));
    document.body.append(element);
    element.start(startRequest);
    await settle();
    expect(speak).toHaveBeenCalledTimes(1);
    cancel.mockClear();
    act(() => { element.pauseNarration(); });
    expect(cancel).toHaveBeenCalled();
    expect(FakeAudio.all).toHaveLength(0);
    expect(events).toHaveLength(0);
  });

  it('does not create or play a recorded clip before a gesture, then starts it after a pointer gesture in the player', async () => {
    setActivation(false);
    const element = makeElement();
    document.body.append(element);
    element.start(startRequest);
    await waitFor(() => expect(element.shadowRoot!.querySelector('h1')?.textContent).toBe('The door'));
    await settle();
    expect(FakeAudio.all).toHaveLength(0);
    await act(async () => { fireEvent.pointerDown(element.shadowRoot!.querySelector('section')!); });
    await settle();
    expect(FakeAudio.all).toHaveLength(1);
    expect(FakeAudio.all[0]!.src).toBe('/clips/en.mp3');
    expect(FakeAudio.all[0]!.play).toHaveBeenCalledTimes(1);
  });

  it('starts the recorded clip without another gesture when the page was already activated at start()', async () => {
    setActivation(true);
    const element = makeElement();
    document.body.append(element);
    element.start(startRequest);
    await settle();
    expect(FakeAudio.all).toHaveLength(1);
    expect(FakeAudio.all[0]!.play).toHaveBeenCalledTimes(1);
  });

  it('requests only the first line clip while it plays, and none for later lines ahead of time', async () => {
    const element = makeElement(stepWith([line('One.', '/clips/one.mp3'), line('Two.', '/clips/two.mp3')]));
    document.body.append(element);
    element.start(startRequest);
    await settle();
    expect(FakeAudio.all.map((clip) => clip.src)).toEqual(['/clips/one.mp3']);
    await settle();
    expect(FakeAudio.all.map((clip) => clip.src)).toEqual(['/clips/one.mp3']);
  });
});
