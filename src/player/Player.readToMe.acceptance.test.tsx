import { createRef } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { parse } from 'yaml';
import { Player, type NarrationEventDetail, type PlayerHandle } from './Player';
import { LocalEngine } from '../engine/local/LocalEngine';
import { StoryYamlSchema } from '../schema/story-yaml';
import type { Engine, Step } from '../engine/types';
import type { LanguagePair } from './LanguageExplorer';

// Read to Me pilot, task 8.1 (Player side). Observable behaviour only: what the child sees and what the Engine and Host are told.

class FakeAudio {
  static all: FakeAudio[] = [];
  /** What `play()` does for every element; tests replace it to block, fail or hold playback. */
  static playImpl: (audio: FakeAudio) => Promise<void> = () => Promise.resolve();
  /** Every assignment to `currentTime` made by the Player, in seconds. `at()` moves the clock without being counted. */
  seeks: number[] = [];
  private time = 0;
  duration = Number.NaN;
  paused = true;
  ended = false;
  onplay: (() => void) | null = null;
  onpause: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeupdate: (() => void) | null = null;
  pause = vi.fn(() => { this.paused = true; });
  play = vi.fn(() => { this.paused = false; return FakeAudio.playImpl(this); });
  removeAttribute = vi.fn();
  load = vi.fn();
  constructor(public src: string) { FakeAudio.all.push(this); }
  get currentTime() { return this.time; }
  set currentTime(value: number) { this.time = value; this.seeks.push(value); }
  /** The playback position moves, as when the clip plays. */
  at(seconds: number) { this.time = seconds; }
  /** The element fires `play`, which starts the clip clock. */
  begin() { this.onplay?.(); }
  /** The clip reaches its natural end: the browser fires `pause` (with `ended` set), then `ended`. */
  finish() { this.paused = true; this.ended = true; this.onpause?.(); this.onended?.(); }
}

class FakeUtterance {
  static all: FakeUtterance[] = [];
  lang = '';
  pitch = 1;
  rate = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) { FakeUtterance.all.push(this); }
}

const speak = vi.fn();
const cancel = vi.fn();
const reject = (name: string) => () => Promise.reject(new DOMException(name, name));

let frames: Map<number, FrameRequestCallback>;
let frameId: number;
/** Runs every animation-frame callback queued so far, once. */
function stepFrame() {
  const due = [...frames.values()];
  frames.clear();
  act(() => { due.forEach((callback) => callback(0)); });
}
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); });
const button = (name: string) => screen.queryByRole('button', { name });
const last = () => FakeAudio.all[FakeAudio.all.length - 1]!;
const completeSpeech = () => act(() => { FakeUtterance.all.splice(0).forEach((utterance) => utterance.onend?.()); });
const hide = (value: 'hidden' | 'visible') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value });
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
};

beforeEach(() => {
  FakeAudio.all = [];
  FakeAudio.playImpl = () => Promise.resolve();
  FakeUtterance.all = [];
  frames = new Map();
  frameId = 1;
  speak.mockReset().mockImplementation(() => {});
  cancel.mockReset();
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('speechSynthesis', { speak, cancel });
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(frameId, callback); return frameId++; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Own property set by the hidden-tab tests; deleting it exposes the jsdom default again.
  delete (document as unknown as Record<string, unknown>).visibilityState;
});

// ---- Compiler through LocalEngine to a rendered Player line (items 1 to 5) ----

const TIMINGS = [
  { word: 'First', startMs: 0, endMs: 400 },
  { word: 'second', startMs: 500, endMs: 900 },
  { word: 'third', startMs: 1000, endMs: 1400 },
];

type SceneOptions = {
  description?: string;
  narration?: unknown[];
  mediaTimestamps?: unknown[];
  lines?: { speaker: string; text: string; audio: string }[];
};

/** Story YAML 2.1 with one scene, every 2.0-required scene field present, invented names only. */
function storyYaml({ description = 'First second third.', narration, mediaTimestamps, lines }: SceneOptions): string {
  return `
schema_version: "2.1"
title: Read to Me acceptance
description: "Invented fixture for the Read to Me acceptance tests."
image: ""
tags: []
difficulty: Easy
session_length: Short
age_group: "6-9"
minimum_age: 6
core_axes: {}
archetypes: []
characters: []
scenes:
  - id: gate
    title: At the gate
    type: narrative
    active_character: null
    description: ${JSON.stringify(description)}
    next_scene: null
    difficulty: null
    media:
      image: null
      audio: /scene.mp3
      video: null${mediaTimestamps ? `\n      timestamps: ${JSON.stringify(mediaTimestamps)}` : ''}
    branches: []
    metadata:
      creative_instruction: Invented fixture scene.${narration ? `\n    narration_timestamps: ${JSON.stringify(narration)}` : ''}${lines ? `\n    lines: ${JSON.stringify(lines)}` : ''}
demo:
  profiles:
    - id: demo-child
      display_name: Demo Child
`;
}

/** The same path the app uses: YAML text, schema parse, LocalEngine, rendered Player. The clip is the first Audio created. */
async function mountCompiled(options: SceneOptions) {
  const story = StoryYamlSchema.parse(parse(storyYaml(options)));
  // The demo loader's unresolved demo narration: these scenes have no authored `lines`, so the clip and description
  // become the Narrator line only under `demo-narration` (S8, speechIntent.ts).
  const engine = new LocalEngine(story, [], undefined, 'demo-narration');
  const respond = vi.spyOn(engine, 'respond');
  const view = render(<Player engine={engine} startRequest={{ activityId: story.title, players: [] }} initialGesture />);
  await screen.findByRole('heading', { name: 'At the gate' });
  await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
  const sound = FakeAudio.all[0]!;
  sound.begin();
  const reading = () => view.container.querySelector('[class*="readingWord"]')?.textContent ?? null;
  const wordButtons = () => screen.queryAllByRole('button').filter((item) => ['First', 'second', 'third'].includes(item.textContent ?? ''));
  const line = () => view.container.querySelector('[class*="dialogue"] p:not([aria-live])')?.textContent ?? null;
  return { sound, respond, reading, wordButtons, line };
}

describe('Read to Me acceptance: Compiler through LocalEngine to a rendered line', () => {
  // 1. Requirement 1.2
  it('1.2: uses narration_timestamps when both sources are present, so the word follows the clip and words seek', async () => {
    const { sound, reading, wordButtons } = await mountCompiled({ narration: TIMINGS, mediaTimestamps: TIMINGS.map((item) => ({ ...item })) });
    sound.at(0.6);
    stepFrame();
    expect(reading()).toBe('second');
    expect(wordButtons()).toHaveLength(3);
  });

  // 2. Requirement 1.3
  it('1.3: both sources present and different gives no highlight and no seek words while the clip still plays', async () => {
    const other = TIMINGS.map((item, index) => (index === 2 ? { ...item, endMs: 1500 } : item));
    const { sound, reading, wordButtons, line } = await mountCompiled({ narration: TIMINGS, mediaTimestamps: other });
    sound.at(0.6);
    stepFrame();
    expect(sound.paused).toBe(false);
    expect(reading()).toBeNull();
    expect(wordButtons()).toHaveLength(0);
    expect(line()).toBe('First second third.');
  });

  // 3. Requirements 1.5 and 1.6
  it('1.5: timing that does not match the text keeps the line and the clip and shows no highlight', async () => {
    const wrong = TIMINGS.map((item, index) => (index === 1 ? { ...item, word: 'ghost' } : item));
    const { sound, reading, wordButtons, line } = await mountCompiled({ narration: wrong });
    sound.at(0.6);
    stepFrame();
    expect(sound.play).toHaveBeenCalledTimes(1);
    expect(reading()).toBeNull();
    expect(wordButtons()).toHaveLength(0);
    expect(line()).toBe('First second third.');
  });

  it('1.6: accepts trailing punctuation after the last matched word', async () => {
    const { sound, reading, wordButtons, line } = await mountCompiled({ description: 'First second third!', narration: TIMINGS });
    sound.at(1.1);
    stepFrame();
    expect(wordButtons()).toHaveLength(3);
    expect(reading()).toBe('third');
    expect(line()).toBe('First second third!');
  });

  // 4. Requirement 1.7
  it('1.7: an unresolved [c:character] placeholder gives no timing, even when the words would otherwise match', async () => {
    const words = ['First', 'c', 'character', 'third'].map((word, index) => ({ word, startMs: index * 300, endMs: index * 300 + 250 }));
    const { sound, reading, wordButtons, line } = await mountCompiled({ description: 'First [c:character] third.', narration: words });
    sound.at(0.4);
    stepFrame();
    expect(reading()).toBeNull();
    expect(wordButtons()).toHaveLength(0);
    expect(line()).toBe('First [c:character] third.');
  });

  // 5. Requirement 1.4
  it('1.4: a scene with authored lines gets no scene timing, so its line has no highlight or seek words', async () => {
    const { sound, reading, wordButtons, line } = await mountCompiled({
      narration: TIMINGS, mediaTimestamps: TIMINGS,
      lines: [{ speaker: 'narrator', text: 'First second third.', audio: '/line.mp3' }],
    });
    expect(sound.src).toBe('/line.mp3');
    sound.at(0.6);
    stepFrame();
    expect(reading()).toBeNull();
    expect(wordButtons()).toHaveLength(0);
    expect(line()).toBe('First second third.');
  });
});

// ---- Playback with a mocked HTMLAudioElement (items 6 to 14, 17) ----

const timedLine = { speakerId: 'narrator', text: 'First second third', audioUrl: '/en.mp3', wordTimings: TIMINGS };
const sceneStep = (lines: Step['node']['lines'], extra: Record<string, unknown> = {}, id = 'gate', version = '1'): Step => ({
  sessionId: 's1', version, ageGroupId: '6-9', players: [], canGoBack: false, progress: { done: 0, total: 2 },
  node: { type: 'scene', id, title: 'At the gate', media: {}, characters: [], speakers: [], lines, overlays: [], interaction: { type: 'continue' }, ...extra } as Step['node'],
});
const plain = (text: string, audioUrl?: string) => ({ speakerId: 'narrator' as const, text, ...(audioUrl ? { audioUrl } : {}) });
const timed = () => sceneStep([timedLine]);
const request = { activityId: 'story', players: [] };

type RespondMock = ReturnType<typeof vi.fn<Engine['respond']>>;

async function mount(step: Step, props: Partial<Parameters<typeof Player>[0]> = {}, respond: RespondMock = vi.fn<Engine['respond']>().mockRejectedValue(new Error('stays on the scene'))) {
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond };
  const view = render(<Player engine={engine} startRequest={request} initialGesture {...props} />);
  await screen.findByRole('heading', { name: 'At the gate' });
  const reading = () => view.container.querySelector('[class*="readingWord"]')?.textContent ?? null;
  const words = () => screen.queryAllByRole('button').filter((item) => ['First', 'second', 'third'].includes(item.textContent ?? ''));
  return { engine, respond, view, reading, words };
}
/** Mounts a step whose first line has a recorded clip, started and running. */
async function playing(step: Step, props: Partial<Parameters<typeof Player>[0]> = {}, respond?: RespondMock) {
  const mounted = await mount(step, props, respond);
  await waitFor(() => expect(FakeAudio.all.length).toBeGreaterThan(0));
  const sound = FakeAudio.all[0]!;
  sound.begin();
  return { ...mounted, sound };
}

describe('Read to Me acceptance: clock, seek, pause and resume', () => {
  // 6. Requirements 3.1 and 3.3
  it('3.1: the highlight follows currentTime across animation frames', async () => {
    const { sound, reading } = await playing(timed());
    expect(reading()).toBe('First');
    sound.at(0.6);
    stepFrame();
    expect(reading()).toBe('second');
    sound.at(1.1);
    stepFrame();
    expect(reading()).toBe('third');
    sound.at(0.45);
    stepFrame();
    expect(reading()).toBeNull();
  });

  it('3.3: the highlight does not move when only wall-clock time passes', async () => {
    const { sound, reading } = await playing(timed());
    sound.at(0.6);
    stepFrame();
    vi.useFakeTimers();
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(reading()).toBe('second');
    stepFrame();
    expect(reading()).toBe('second');
  });

  // 7. Requirements 4.1 and 4.3
  it('4.1, 4.3: activating a word sets currentTime to its start and makes no respond call', async () => {
    const { sound, respond } = await playing(timed());
    fireEvent.click(screen.getByRole('button', { name: 'second' }));
    expect(sound.seeks).toEqual([0.5]);
    expect(sound.currentTime).toBe(0.5);
    await settle();
    expect(respond).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'At the gate' })).toBeTruthy();
  });

  // 8. Requirements 5.2 and 5.3
  it('5.2, 5.3: Pause then Resume uses the same element at the same position, with no new Audio and no speech', async () => {
    const { sound, reading } = await playing(timed());
    sound.at(1.2);
    stepFrame();
    expect(reading()).toBe('third');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    act(() => { sound.onpause?.(); });
    expect(sound.pause).toHaveBeenCalled();
    expect(reading()).toBeNull();
    expect(button('Resume')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(sound.play).toHaveBeenCalledTimes(2);
    expect(FakeAudio.all).toHaveLength(1);
    expect(sound.currentTime).toBe(1.2);
    expect(sound.seeks).toEqual([]);
    expect(speak).not.toHaveBeenCalled();
  });
});

describe('Read to Me acceptance: interruptions', () => {
  const quiet = () => sceneStep([plain('Welcome.', '/welcome.mp3')], { autoAdvance: false });

  // 9. Requirements 6.2 and 6.3
  it('6.3: a hidden tab pauses, offers Resume, and does not resume when visible again', async () => {
    const { sound } = await playing(quiet());
    hide('hidden');
    expect(sound.pause).toHaveBeenCalled();
    act(() => { sound.onpause?.(); });
    expect(button('Resume')).not.toBeNull();
    hide('visible');
    expect(button('Resume')).not.toBeNull();
    expect(sound.play).toHaveBeenCalledTimes(1);
  });

  it('6.2: a pause the Player did not start offers Resume and does not resume by itself', async () => {
    const { sound } = await playing(quiet());
    sound.paused = true;
    act(() => { sound.onpause?.(); });
    expect(button('Resume')).not.toBeNull();
    expect(button('Pause')).toBeNull();
    await settle();
    expect(sound.play).toHaveBeenCalledTimes(1);
  });

  it('6.3: a line that starts while the tab is hidden stays paused until the child resumes', async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    await mount(quiet());
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    const sound = FakeAudio.all[0]!;
    await settle();
    expect(sound.play).not.toHaveBeenCalled();
    expect(button('Resume')).not.toBeNull();
    hide('visible');
    expect(sound.play).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(sound.play).toHaveBeenCalledTimes(1);
    expect(FakeAudio.all).toHaveLength(1);
  });

  // 10. Requirements 6.4 and 8.6: the Host answers a state change by pausing, inside the same call.
  describe('a Host that calls pauseNarration() synchronously from its onNarration listener', () => {
    const mountHost = async (pauseOn: 'started' | 'resumed') => {
      const ref = createRef<PlayerHandle>();
      const states: string[] = [];
      let armed = true;
      const onNarration = (detail: NarrationEventDetail) => {
        states.push(detail.state);
        if (armed && detail.state === pauseOn) { armed = false; ref.current!.pauseNarration(); }
      };
      const mounted = await mount(quiet(), { ref, onNarration });
      return { ...mounted, states };
    };

    it('6.4, 8.6: on started, play() is never called, the clip stays paused, Resume is shown and plays the same element', async () => {
      const { states } = await mountHost('started');
      await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
      const sound = FakeAudio.all[0]!;
      await settle();
      expect(states).toEqual(['started', 'paused']);
      expect(sound.play).not.toHaveBeenCalled();
      expect(sound.paused).toBe(true);
      expect(button('Resume')).not.toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
      expect(sound.play).toHaveBeenCalledTimes(1);
      expect(FakeAudio.all).toHaveLength(1);
      expect(states).toEqual(['started', 'paused', 'resumed']);
    });

    it('6.4, 8.6: on resumed, play() is not called again, the clip stays paused, and Resume plays the same element', async () => {
      const { states } = await mountHost('resumed');
      await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
      const sound = FakeAudio.all[0]!;
      sound.begin();
      sound.at(0.8);
      fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
      act(() => { sound.onpause?.(); });
      fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
      expect(states).toEqual(['started', 'paused', 'resumed', 'paused']);
      expect(sound.play).toHaveBeenCalledTimes(1);
      expect(sound.paused).toBe(true);
      expect(button('Resume')).not.toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
      expect(sound.play).toHaveBeenCalledTimes(2);
      expect(sound.currentTime).toBe(0.8);
      expect(FakeAudio.all).toHaveLength(1);
    });
  });

  // 11. Requirement 6.1
  describe('6.1: each Competing_Surface stops narration', () => {
    const narrating = async (step: Step, props: Partial<Parameters<typeof Player>[0]> = {}) => {
      const mounted = await mount(step, props);
      await waitFor(() => expect(FakeAudio.all.length).toBeGreaterThan(0));
      return { ...mounted, narration: FakeAudio.all[0]! };
    };
    const expectStopped = (narration: FakeAudio) => {
      expect(narration.pause).toHaveBeenCalled();
      expect(button('Pause')).toBeNull();
      expect(cancel).toHaveBeenCalled();
    };

    it('an instruction replay', async () => {
      const { narration } = await narrating(sceneStep([plain('Welcome.', '/welcome.mp3')], { autoAdvance: false, task: { text: 'Look.', audioUrl: '/task.mp3' } }));
      act(() => { narration.onended?.(); });
      const clip = last();
      expect(clip.src).toBe('/welcome.mp3');
      expect(button('Pause')).not.toBeNull();
      cancel.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Replay instruction' }));
      expectStopped(clip);
      expect(last().src).toBe('/task.mp3');
    });

    it('a reveal', async () => {
      const practice = sceneStep([plain('Welcome.', '/welcome.mp3')], { autoAdvance: false, interaction: { type: 'choices', options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], local: { correctId: 'yes', outcomes: { yes: { onCorrect: { line: { text: 'Here is why.', audioUrl: '/why.mp3' } } } } } } });
      const { narration } = await narrating(practice);
      expect(button('Pause')).not.toBeNull();
      cancel.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
      expectStopped(narration);
      expect(last().src).toBe('/why.mp3');
    });

    it('the Compare panel', async () => {
      const pair: LanguagePair = { sceneId: 'gate', lineIndex: 0, en: { text: 'Welcome.', audioUrl: '/welcome.mp3' }, af: { text: 'Welkom.', audioUrl: '/af.mp3' }, links: [] };
      const { narration } = await narrating(sceneStep([plain('Welcome.', '/welcome.mp3')], { autoAdvance: false }), { languagePair: () => pair, secondLanguage: 'af' });
      expect(button('Pause')).not.toBeNull();
      cancel.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Compare English and Afrikaans' }));
      expectStopped(narration);
    });

    it('a word tool', async () => {
      const pair: LanguagePair = { sceneId: 'gate', lineIndex: 0, en: { text: 'Welcome.', audioUrl: '/en.mp3' }, af: { text: 'Welkom.', audioUrl: '/af.mp3' }, links: [],
        soundSpelling: [{ id: 'welkom', word: 'Welkom', ageGroups: ['6-9'], spell: [...'welkom'].map((letter) => ({ letter, clipUrl: `/${letter}.mp3` })) }] };
      const { narration } = await narrating(sceneStep([plain('Welkom.', '/af.mp3')], { autoAdvance: false }), { languagePair: () => pair, locale: 'af' });
      expect(button('Pouseer')).not.toBeNull();
      cancel.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Spel' }));
      expect(narration.pause).toHaveBeenCalled();
      expect(button('Pouseer')).toBeNull();
      expect(cancel).toHaveBeenCalled();
      expect(last().src).toBe('/w.mp3');
    });
  });
});

describe('Read to Me acceptance: auto-advance', () => {
  // 12. Requirement 7.3
  it('7.3: the last recorded clip of an autoAdvance continue scene ending with narration on submits continue exactly once', async () => {
    const respond = vi.fn<Engine['respond']>().mockRejectedValue(new Error('stays on the scene'));
    await mount(sceneStep([plain('One.', '/one.mp3'), plain('Two.', '/two.mp3')], { autoAdvance: true }), {}, respond);
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    act(() => { last().onended?.(); });
    await waitFor(() => expect(FakeAudio.all).toHaveLength(2));
    await settle();
    expect(respond).not.toHaveBeenCalled();
    const ended = last().onended!;
    act(() => { ended(); ended(); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    await settle();
    expect(respond).toHaveBeenCalledWith('s1', expect.objectContaining({ answer: { kind: 'continue' } }), expect.anything());
    expect(respond).toHaveBeenCalledTimes(1);
  });

  // 13. Requirements 7.2, 7.4, 7.5
  describe('7.2, 7.4, 7.5: no respond call in Silent_Mode', () => {
    const expectWaiting = async (respond: RespondMock) => {
      await settle();
      expect(respond).not.toHaveBeenCalled();
      expect(button('Next')).not.toBeNull();
    };

    it('with no audio, when browser speech finishes', async () => {
      const respond = vi.fn<Engine['respond']>().mockRejectedValue(new Error('stays on the scene'));
      await mount(sceneStep([plain('No sound here.')], { autoAdvance: true }), {}, respond);
      await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
      completeSpeech();
      await expectWaiting(respond);
    });

    it('with failed audio while speech is available', async () => {
      const respond = vi.fn<Engine['respond']>().mockRejectedValue(new Error('stays on the scene'));
      await mount(sceneStep([plain('Broken clip.', '/broken.mp3')], { autoAdvance: true }), {}, respond);
      await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
      act(() => { last().onerror?.(); });
      completeSpeech();
      expect(speak).not.toHaveBeenCalled();
      await expectWaiting(respond);
    });

    it('when muted', async () => {
      const respond = vi.fn<Engine['respond']>().mockRejectedValue(new Error('stays on the scene'));
      await mount(sceneStep([plain('Muted line.', '/muted.mp3')], { autoAdvance: true }), { muted: true }, respond);
      await settle();
      expect(FakeAudio.all).toHaveLength(0);
      await expectWaiting(respond);
    });

    it('with narration off and the line replayed', async () => {
      const respond = vi.fn<Engine['respond']>().mockRejectedValue(new Error('stays on the scene'));
      await mount(sceneStep([plain('Welcome.', '/welcome.mp3')], { autoAdvance: true }), {}, respond);
      await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
      fireEvent.click(screen.getByRole('button', { name: 'Narration on' }));
      fireEvent.click(screen.getByRole('button', { name: 'Replay line' }));
      expect(FakeAudio.all).toHaveLength(2);
      act(() => { last().finish(); });
      await expectWaiting(respond);
    });
  });
});

describe('Read to Me acceptance: failure classification', () => {
  const welcome = (extra: Record<string, unknown> = {}) => sceneStep([plain('Welcome.', '/welcome.mp3')], { autoAdvance: false, ...extra });
  const withStates = () => {
    const states: string[] = [];
    return { states, onNarration: (detail: NarrationEventDetail) => { states.push(detail.state); } };
  };

  // 14. Requirements 8.3 to 8.5
  it('8.4: NotAllowedError shows Play, is not failed, keeps text and Next, and retries only from Play', async () => {
    FakeAudio.playImpl = reject('NotAllowedError');
    const { states, onNarration } = withStates();
    const { respond } = await mount(welcome(), { onNarration });
    await waitFor(() => expect(button('Play')).not.toBeNull());
    expect(states).not.toContain('failed');
    expect(screen.getByText('Welcome.')).toBeTruthy();
    expect(button('Next')).not.toBeNull();
    const sound = last();
    await settle();
    expect(sound.play).toHaveBeenCalledTimes(1);
    FakeAudio.playImpl = () => Promise.resolve();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await settle();
    expect(sound.play).toHaveBeenCalledTimes(2);
    expect(states).toEqual(['started', 'started']);
    expect(respond).not.toHaveBeenCalled();
  });

  it('8.3: a failed clip is reported failed, leaves the text and Next, and starts no speech', async () => {
    const { states, onNarration } = withStates();
    await mount(welcome(), { onNarration });
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    act(() => { last().onerror?.(); });
    await settle();
    expect(states).toEqual(['started', 'failed']);
    expect(screen.getByText('Welcome.')).toBeTruthy();
    expect(button('Next')).not.toBeNull();
    expect(button('Play')).toBeNull();
    expect(speak).not.toHaveBeenCalled();
    expect(FakeAudio.all).toHaveLength(1);
  });

  it('8.5: an AbortError after the Player\'s own stop is reported stopped, not failed', async () => {
    let abort: (reason: unknown) => void = () => {};
    FakeAudio.playImpl = () => new Promise<void>((_resolve, rejectPlay) => { abort = rejectPlay; });
    const { states, onNarration } = withStates();
    await mount(welcome(), { onNarration });
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Narration on' }));
    await act(async () => { abort(new DOMException('The play() request was interrupted', 'AbortError')); await Promise.resolve(); });
    expect(states).toEqual(['started', 'stopped']);
  });

  it('8.5: a natural end is reported ended, not paused', async () => {
    const { states, onNarration } = withStates();
    await playing(welcome(), { onNarration });
    act(() => { last().finish(); });
    expect(states).toEqual(['started', 'ended']);
    expect(button('Resume')).toBeNull();
  });

  it('8.4, 8.5: a blocked clip abandoned by a step change is reported stopped', async () => {
    FakeAudio.playImpl = reject('NotAllowedError');
    const { states, onNarration } = withStates();
    const nextStep = sceneStep([plain('Inside.')], { autoAdvance: false }, 'hall', '2');
    const respond = vi.fn<Engine['respond']>().mockResolvedValue(nextStep);
    await mount(welcome(), { onNarration }, respond);
    await waitFor(() => expect(button('Play')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    await settle();
    expect(states[states.length - 1]).toBe('stopped');
    expect(states).not.toContain('failed');
    expect(button('Play')).toBeNull();
  });
});

describe('Read to Me acceptance: keyboard and motion', () => {
  const words = () => screen.getAllByRole('button').filter((item) => ['First', 'second', 'third'].includes(item.textContent ?? ''));
  const word = (name: string) => screen.getByRole('button', { name });

  // 17. Requirements 3.8, 4.4, 4.5
  it('4.4: a timed line is one tab stop', async () => {
    await playing(timed());
    expect(words()).toHaveLength(3);
    expect(words().filter((item) => item.tabIndex === 0)).toHaveLength(1);
  });

  it('4.5: Left and Right move focus between timed words', async () => {
    await playing(timed());
    word('First').focus();
    fireEvent.keyDown(word('First'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(word('second'));
    fireEvent.keyDown(word('second'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(word('third'));
    fireEvent.keyDown(word('third'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(word('second'));
    expect(words().filter((item) => item.tabIndex === 0)).toEqual([word('second')]);
  });

  it('4.5: Enter seeks once', async () => {
    const { sound } = await playing(timed());
    word('second').focus();
    fireEvent.keyDown(word('second'), { key: 'Enter' });
    expect(sound.seeks).toEqual([0.5]);
  });

  it('4.5: Space seeks once, on the key press and not again on key release', async () => {
    const { sound } = await playing(timed());
    word('third').focus();
    fireEvent.keyDown(word('third'), { key: ' ' });
    fireEvent.keyUp(word('third'), { key: ' ' });
    expect(sound.seeks).toEqual([1]);
  });

  it('3.8, 4.5: focus stays on the focused word while the highlight moves, and the announcer line does not change', async () => {
    const { sound, reading, view } = await playing(timed());
    const announcer = view.container.querySelector('[aria-live="polite"]')!;
    const announced = announcer.textContent;
    word('second').focus();
    sound.at(0.6);
    stepFrame();
    expect(reading()).toBe('second');
    sound.at(1.1);
    stepFrame();
    expect(reading()).toBe('third');
    expect(document.activeElement).toBe(word('second'));
    expect(words().filter((item) => item.tabIndex === 0)).toEqual([word('second')]);
    expect(announcer.textContent).toBe(announced);
    expect(announced).toContain('First second third');
  });

  // 18. Requirement 3.6. jsdom does not evaluate media queries, so this reads the stylesheet source.
  // The real `prefers-reduced-motion: reduce` check runs in the Playwright harness (part 2).
  it('3.6: the highlight has no transition or animation inside a prefers-reduced-motion: reduce rule', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/player/Player.module.css'), 'utf8');
    const blocks = [...css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([^{}]*\{[^{}]*\}[^{}]*)\}/g)].map((match) => match[1]!);
    const block = blocks.find((body) => /\.readingWord\s*\{[^}]*\}/.test(body));
    expect(block).toBeDefined();
    const rule = /\.readingWord\s*\{([^}]*)\}/.exec(block!)![1]!;
    expect(rule).toMatch(/transition:\s*none/);
    expect(rule).toMatch(/animation:\s*none/);
  });
});
