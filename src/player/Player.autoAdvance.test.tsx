import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fc from 'fast-check';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';
import type { LanguagePair } from './LanguageExplorer';

class FakeAudio {
  static all: FakeAudio[] = [];
  /** What `play()` does for every element; tests replace it to block or fail playback. */
  static playImpl: (audio: FakeAudio) => Promise<void> = () => Promise.resolve();
  currentTime = 0;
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

const line = (text: string, audioUrl?: string) => ({ speakerId: 'narrator' as const, text, ...(audioUrl ? { audioUrl } : {}) });
const sceneWith = (lines: Step['node']['lines'], extra: Record<string, unknown> = {}): Step => ({
  sessionId: 's1', version: '1', ageGroupId: '6-9', players: [], canGoBack: false, progress: { done: 0, total: 2 },
  node: { type: 'scene', id: 'gate', title: 'At the gate', media: {}, characters: [], speakers: [], lines, overlays: [], autoAdvance: true, interaction: { type: 'continue' }, ...extra } as Step['node'],
});
const next: Step = { ...sceneWith([line('Inside.')]), version: '2', node: { ...sceneWith([line('Inside.')]).node, id: 'hall', title: 'In the hall' } };
const request = { activityId: 'story', players: [] };

async function mount(step: Step, props: Partial<Parameters<typeof Player>[0]> = {}, respond = vi.fn().mockRejectedValue(new Error('stays on the scene'))) {
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond };
  const view = render(<Player engine={engine} startRequest={request} initialGesture {...props} />);
  await screen.findByRole('heading', { name: 'At the gate' });
  return { engine, respond, view };
}
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const button = (name: string) => screen.queryByRole('button', { name });
const last = () => FakeAudio.all[FakeAudio.all.length - 1]!;
const completeSpeech = () => act(() => { FakeUtterance.all.splice(0).forEach((utterance) => utterance.onend?.()); });

beforeEach(() => {
  FakeAudio.all = [];
  FakeAudio.playImpl = () => Promise.resolve();
  FakeUtterance.all = [];
  speak.mockReset().mockImplementation(() => {});
  cancel.mockReset();
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('speechSynthesis', { speak, cancel });
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Own property set by the hidden-tab tests; deleting it exposes the jsdom default again.
  delete (document as unknown as Record<string, unknown>).visibilityState;
});

describe('auto-advance gate', () => {
  // Feature: read-to-me-pilot, Property 6: Speech completion never submits an Answer
  // Validates: Requirements 7.2, 7.3, 7.4
  it('never calls respond when speech completes, for any mix of missing, failed or blocked audio, mute and narration off', async () => {
    const audioKind = fc.constantFrom('missing', 'error', 'blocked', 'rejected');
    await fc.assert(fc.asyncProperty(fc.array(audioKind, { minLength: 1, maxLength: 2 }), fc.boolean(), fc.boolean(), async (kinds, muted, narrationOff) => {
      FakeAudio.all = [];
      FakeUtterance.all = [];
      speak.mockClear();
      // Lines are built per kind; the clip's behaviour is chosen from the url.
      FakeAudio.playImpl = (audio) => audio.src.startsWith('/blocked') ? reject('NotAllowedError')() : audio.src.startsWith('/rejected') ? reject('NotSupportedError')() : Promise.resolve();
      const lines = kinds.map((kind, index) => line(`Line ${index}`, kind === 'missing' ? undefined : `/${kind}-${index}.mp3`));
      const { respond, view } = await mount(sceneWith(lines), { muted });
      if (narrationOff) fireEvent.click(screen.getByRole('button', { name: 'Narration on' }));
      if (!muted && narrationOff) fireEvent.click(screen.getByRole('button', { name: 'Replay line' }));
      for (let round = 0; round < 6; round += 1) {
        FakeAudio.all.filter((audio) => audio.src.startsWith('/error')).forEach((audio) => act(() => { audio.onerror?.(); }));
        completeSpeech();
        await settle();
      }
      expect(respond).not.toHaveBeenCalled();
      view.unmount();
    }), { numRuns: 15 });
  });

  it('submits continue once when the recorded last line ends, and not again when the line is replayed and ends', async () => {
    const { respond } = await mount(sceneWith([line('Welcome.', '/welcome.mp3')]));
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    const ended = last().onended!;
    act(() => { ended(); ended(); });
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond).toHaveBeenCalledWith('s1', expect.objectContaining({ answer: { kind: 'continue' } }), expect.anything());
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Replay line' }));
    expect(FakeAudio.all).toHaveLength(2);
    act(() => { last().onended?.(); });
    await settle();
    expect(respond).toHaveBeenCalledTimes(1);
  });

  it('does not auto-advance a mixed scene that ends on a speech line, keeps Next, and ignores elapsed time', async () => {
    const { respond } = await mount(sceneWith([line('First.', '/first.mp3'), line('Second.')]));
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    act(() => { last().onended?.(); });
    await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
    completeSpeech();
    await settle();
    vi.useFakeTimers();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(respond).not.toHaveBeenCalled();
    expect(button('Next')).not.toBeNull();
  });

  it('does not auto-advance when the recorded last line is replayed with narration off, and keeps Next', async () => {
    const { respond } = await mount(sceneWith([line('Welcome.', '/welcome.mp3')]));
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Narration on' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replay line' }));
    expect(FakeAudio.all).toHaveLength(2);
    act(() => { last().onended?.(); });
    await settle();
    expect(respond).not.toHaveBeenCalled();
    expect(button('Next')).not.toBeNull();
  });
});

describe('interruptions in the Player', () => {
  const quiet = () => sceneWith([line('Welcome.', '/welcome.mp3')], { autoAdvance: false });

  it('shows Resume when the clip is paused from outside, and does not resume by itself', async () => {
    await mount(quiet());
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    const sound = last();
    act(() => { sound.onplay?.(); });
    expect(button('Pause')).not.toBeNull();
    sound.paused = true;
    act(() => { sound.onpause?.(); });
    expect(button('Resume')).not.toBeNull();
    expect(button('Pause')).toBeNull();
    expect(sound.play).toHaveBeenCalledTimes(1);
  });

  it('shows neither Pause nor Resume when the element pauses at the clip\'s natural end', async () => {
    await mount(quiet());
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    const sound = last();
    act(() => { sound.onplay?.(); });
    sound.paused = true;
    sound.ended = true;
    act(() => { sound.onpause?.(); sound.onended?.(); });
    expect(button('Resume')).toBeNull();
    expect(button('Pause')).toBeNull();
  });

  it('pauses when the tab is hidden and stays paused when it becomes visible', async () => {
    await mount(quiet());
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    const sound = last();
    act(() => { sound.onplay?.(); });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(sound.pause).toHaveBeenCalled();
    act(() => { sound.onpause?.(); });
    expect(button('Resume')).not.toBeNull();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(button('Resume')).not.toBeNull();
    expect(sound.play).toHaveBeenCalledTimes(1);
  });

  it('removes its visibilitychange listener when the Player unmounts', async () => {
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    const { view } = await mount(quiet());
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    const listener = added.mock.calls.find(([type]) => type === 'visibilitychange')?.[1];
    expect(listener).toBeDefined();
    view.unmount();
    expect(removed).toHaveBeenCalledWith('visibilitychange', listener);
  });
});

describe('blocked and failed clips', () => {
  const welcome = () => sceneWith([line('Welcome.', '/welcome.mp3')]);

  it('offers Play for a blocked clip, with no speech, and retries the same element', async () => {
    FakeAudio.playImpl = reject('NotAllowedError');
    const { respond } = await mount(welcome());
    await waitFor(() => expect(button('Play')).not.toBeNull());
    expect(speak).not.toHaveBeenCalled();
    expect(screen.getByText('Welcome.')).toBeTruthy();
    const sound = last();
    FakeAudio.playImpl = () => Promise.resolve();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await settle();
    expect(FakeAudio.all).toHaveLength(1);
    expect(sound.play).toHaveBeenCalledTimes(2);
    expect(button('Play')).toBeNull();
    expect(button('Pause')).not.toBeNull();
    expect(speak).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
  });

  it('keeps a blocked clip from advancing: Next stays and respond is not called', async () => {
    FakeAudio.playImpl = reject('NotAllowedError');
    const { respond } = await mount(welcome());
    await waitFor(() => expect(button('Play')).not.toBeNull());
    expect(button('Next')).not.toBeNull();
    expect(respond).not.toHaveBeenCalled();
  });

  it.each([
    ['an error event', () => {}, () => { act(() => { last().onerror?.(); }); }],
    ['a NotSupportedError rejection', () => { FakeAudio.playImpl = reject('NotSupportedError'); }, () => {}],
    ['a rejection that is not a DOMException', () => { FakeAudio.playImpl = () => Promise.reject(new Error('network')); }, () => {}],
  ])('leaves the line silent after %s: no retry, no speech, text and Next stay', async (_name, before, after) => {
    before();
    const { respond } = await mount(welcome());
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    after();
    await settle();
    expect(button('Play')).toBeNull();
    expect(button('Pause')).toBeNull();
    expect(speak).not.toHaveBeenCalled();
    expect(FakeUtterance.all).toHaveLength(0);
    expect(FakeAudio.all).toHaveLength(1);
    expect(screen.getByText('Welcome.')).toBeTruthy();
    expect(button('Next')).not.toBeNull();
    expect(respond).not.toHaveBeenCalled();
  });
});
describe('competing surfaces stop narration', () => {
  /** Narration is playing on the first element; the surface's own clip, if any, is created after it. */
  async function playing(step: Step, props: Partial<Parameters<typeof Player>[0]> = {}) {
    const mounted = await mount(step, props);
    await waitFor(() => expect(FakeAudio.all.length).toBeGreaterThan(0));
    return { ...mounted, narration: FakeAudio.all[0]! };
  }
  const expectStopped = (narration: FakeAudio) => {
    expect(narration.pause).toHaveBeenCalled();
    expect(button('Pause')).toBeNull();
    expect(cancel).toHaveBeenCalled();
  };

  it('stops narration when an instruction is replayed', async () => {
    const { narration } = await playing(sceneWith([line('Welcome.', '/welcome.mp3')], { task: { text: 'Look.', audioUrl: '/task.mp3' }, autoAdvance: false }));
    // The task clip plays first; narration starts when it ends.
    expect(narration.src).toBe('/task.mp3');
    act(() => { narration.onended?.(); });
    const clip = last();
    expect(clip.src).toBe('/welcome.mp3');
    expect(button('Pause')).not.toBeNull();
    cancel.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Replay instruction' }));
    expectStopped(clip);
    expect(last().src).toBe('/task.mp3');
  });

  it('stops narration when a held reveal clip starts', async () => {
    const practice = sceneWith([line('Welcome.', '/welcome.mp3')], { autoAdvance: false, interaction: { type: 'choices', options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], local: { correctId: 'yes', outcomes: { yes: { onCorrect: { line: { text: 'Here is why.', audioUrl: '/why.mp3' } } } } } } });
    const { narration } = await playing(practice);
    expect(button('Pause')).not.toBeNull();
    cancel.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expectStopped(narration);
    expect(last().src).toBe('/why.mp3');
  });

  const comparePair: LanguagePair = { sceneId: 'gate', lineIndex: 0, en: { text: 'Welcome.', audioUrl: '/welcome.mp3' }, af: { text: 'Welkom.', audioUrl: '/af.mp3' }, links: [] };
  const comparing = () => playing(sceneWith([line('Welcome.', '/welcome.mp3')], { autoAdvance: false }), { languagePair: () => comparePair, secondLanguage: 'af' });

  it('stops narration when the Compare panel opens', async () => {
    const { narration } = await comparing();
    expect(button('Pause')).not.toBeNull();
    cancel.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Compare English and Afrikaans' }));
    expectStopped(narration);
  });

  it('stops narration restarted while Compare is open when a Compare replay starts', async () => {
    await comparing();
    fireEvent.click(screen.getByRole('button', { name: 'Compare English and Afrikaans' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replay line' }));
    const restarted = last();
    expect(restarted.src).toBe('/welcome.mp3');
    expect(button('Pause')).not.toBeNull();
    cancel.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Hoor Afrikaans weer' }));
    expectStopped(restarted);
    expect(last().src).toBe('/af.mp3');
  });
  it('stops narration when a word tool starts', async () => {
    const pair: LanguagePair = { sceneId: 'gate', lineIndex: 0, en: { text: 'Welcome.', audioUrl: '/en.mp3' }, af: { text: 'Welkom.', audioUrl: '/af.mp3' }, links: [],
      soundSpelling: [{ id: 'welkom', word: 'Welkom', ageGroups: ['6-9'], spell: [...'welkom'].map((letter) => ({ letter, clipUrl: `/${letter}.mp3` })) }] };
    const { narration } = await playing(sceneWith([line('Welkom.', '/af.mp3')], { autoAdvance: false }), { languagePair: () => pair, locale: 'af' });
    expect(button('Pouseer')).not.toBeNull();
    cancel.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Spel' }));
    expect(narration.pause).toHaveBeenCalled();
    expect(button('Pouseer')).toBeNull();
    expect(cancel).toHaveBeenCalled();
    expect(last().src).toBe('/w.mp3');
  });
});
