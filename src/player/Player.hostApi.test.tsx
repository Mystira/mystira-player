import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Player, type NarrationEventDetail, type PlayerHandle } from './Player';
import type { Engine, Step } from '../engine/types';
import type { LanguagePair } from './LanguageExplorer';

class FakeAudio {
  static all: FakeAudio[] = [];
  currentTime = 0;
  duration = Number.NaN;
  paused = true;
  onplay?: () => void;
  onpause?: () => void;
  onended?: () => void;
  onerror?: () => void;
  ontimeupdate?: () => void;
  play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  pause = vi.fn(() => { this.paused = true; });
  removeAttribute = vi.fn();
  load = vi.fn();
  constructor(public src: string) { FakeAudio.all.push(this); }
}

const step: Step = {
  sessionId: 'session-1', version: '1', ageGroupId: '6-9', players: [],
  node: {
    type: 'scene', id: 'door', title: 'The door', media: {}, characters: [], speakers: [],
    lines: [{ speakerId: 'ghost', text: 'Fire, fire!', audioUrl: '/clips/en.mp3' }],
    overlays: [], interaction: { type: 'continue' },
  },
};
let engine: Engine;

beforeEach(() => {
  FakeAudio.all = [];
  engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond: vi.fn() };
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Player host API (React export)', () => {
  it('pauseNarration on the ref handle pauses the playing clip, keeps its position and offers Resume', async () => {
    const ref = createRef<PlayerHandle>();
    render(<Player ref={ref} engine={engine} startRequest={{ activityId: 'story', players: [] }} initialGesture />);
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    const clip = FakeAudio.all[0]!;
    clip.currentTime = 1.5;
    act(() => { ref.current!.pauseNarration(); });
    expect(FakeAudio.all).toHaveLength(1);
    expect(clip.paused).toBe(true);
    expect(clip.currentTime).toBe(1.5);
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDefined();
  });

  it('pauseNarration stops a playing task guide clip and starts no line clip; Replay line still works', async () => {
    const guided: Step = { ...step, node: { type: 'scene', id: 'door', title: 'The door', media: {}, characters: [], speakers: [], lines: [{ speakerId: 'ghost', text: 'Fire, fire!', audioUrl: '/clips/en.mp3' }], overlays: [], interaction: { type: 'continue' }, task: { text: 'Listen.', audioUrl: '/clips/guide.mp3' } } };
    engine = { startSession: vi.fn().mockResolvedValue(guided), resumeSession: vi.fn(), respond: vi.fn() };
    const ref = createRef<PlayerHandle>();
    render(<Player ref={ref} engine={engine} startRequest={{ activityId: 'story', players: [] }} initialGesture />);
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    const guide = FakeAudio.all[0]!;
    expect(guide.src).toBe('/clips/guide.mp3');
    act(() => { ref.current!.pauseNarration(); });
    expect(guide.paused).toBe(true);
    // The browser would fire ended or reject the aborted play; neither may start the first line.
    act(() => { guide.onended?.(); guide.onerror?.(); });
    await act(async () => { await Promise.resolve(); });
    expect(FakeAudio.all).toHaveLength(1);
    act(() => { screen.getByRole('button', { name: 'Replay line' }).click(); });
    await waitFor(() => expect(FakeAudio.all).toHaveLength(2));
    expect(FakeAudio.all[1]!.src).toBe('/clips/guide.mp3');
  });

  it('onNarration receives the same state-only detail shape as the element event', async () => {
    const onNarration = vi.fn<(detail: NarrationEventDetail) => void>();
    const ref = createRef<PlayerHandle>();
    render(<Player ref={ref} engine={engine} startRequest={{ activityId: 'story', players: [] }} initialGesture onNarration={onNarration} />);
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    act(() => { ref.current!.pauseNarration(); });
    expect(onNarration.mock.calls.map(([detail]) => detail.state)).toEqual(['started', 'paused']);
    for (const [detail] of onNarration.mock.calls) {
      expect(Object.keys(detail).sort()).toEqual(['nodeId', 'sessionId', 'state']);
      expect(detail).toMatchObject({ sessionId: 'session-1', nodeId: 'door' });
      for (const value of Object.values(detail)) {
        expect(value).not.toContain('Fire, fire!');
        expect(value).not.toContain('/clips/en.mp3');
      }
    }
  });
  const sceneOf = (extra: Record<string, unknown>): Step => ({ ...step, node: { ...step.node, autoAdvance: false, ...extra } as Step['node'] });
  const mountWith = async (scene: Step, props: Partial<Parameters<typeof Player>[0]> = {}) => {
    const ref = createRef<PlayerHandle>();
    const respond = vi.fn().mockRejectedValue(new Error('stays on the scene'));
    engine = { startSession: vi.fn().mockResolvedValue(scene), resumeSession: vi.fn(), respond };
    render(<Player ref={ref} engine={engine} startRequest={{ activityId: 'story', players: [] }} initialGesture {...props} />);
    await screen.findByRole('heading', { name: 'The door' });
    await waitFor(() => expect(FakeAudio.all.length).toBeGreaterThan(0));
    return { ref, respond };
  };
  it('pauseNarration stops a playing comparison replay and starts no audio', async () => {
    const pair: LanguagePair = { sceneId: 'door', lineIndex: 0, en: { text: 'Fire, fire!', audioUrl: '/clips/en.mp3' }, af: { text: 'Vuur!', audioUrl: '/clips/af.mp3' }, links: [] };
    const { ref } = await mountWith(sceneOf({}), { languagePair: () => pair, secondLanguage: 'af' });
    fireEvent.click(screen.getByRole('button', { name: 'Compare English and Afrikaans' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hoor Afrikaans weer' }));
    const replay = FakeAudio.all[FakeAudio.all.length - 1]!;
    expect(replay.src).toBe('/clips/af.mp3');
    replay.paused = false;
    const started = FakeAudio.all.length;
    act(() => { ref.current!.pauseNarration(); });
    expect(replay.pause).toHaveBeenCalled();
    expect(FakeAudio.all).toHaveLength(started);
  });
  it('pauseNarration stops a playing word tool and starts no audio', async () => {
    const pair: LanguagePair = { sceneId: 'door', lineIndex: 0, en: { text: 'Fire, fire!', audioUrl: '/clips/en.mp3' }, af: { text: 'Welkom.', audioUrl: '/clips/af.mp3' }, links: [],
      soundSpelling: [{ id: 'welkom', word: 'Welkom', ageGroups: ['6-9'], spell: [...'welkom'].map((letter) => ({ letter, clipUrl: '/' + letter + '.mp3' })) }] };
    const { ref } = await mountWith(sceneOf({ lines: [{ speakerId: 'ghost', text: 'Welkom.', audioUrl: '/clips/af.mp3' }] }), { languagePair: () => pair, locale: 'af' });
    fireEvent.click(screen.getByRole('button', { name: 'Spel' }));
    const tool = FakeAudio.all[FakeAudio.all.length - 1]!;
    expect(tool.src).toBe('/w.mp3');
    tool.paused = false;
    const started = FakeAudio.all.length;
    act(() => { ref.current!.pauseNarration(); });
    expect(tool.pause).toHaveBeenCalled();
    expect(FakeAudio.all).toHaveLength(started);
  });
  it('pauseNarration stops a playing reveal clip, keeps Next available and does not continue by itself', async () => {
    const practice = sceneOf({ interaction: { type: 'choices', options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], local: { correctId: 'yes', outcomes: { yes: { onCorrect: { line: { text: 'Here is why.', audioUrl: '/clips/why.mp3' } } } } } } });
    const { ref, respond } = await mountWith(practice);
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    const reveal = FakeAudio.all[FakeAudio.all.length - 1]!;
    expect(reveal.src).toBe('/clips/why.mp3');
    reveal.paused = false;
    const next = screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    const started = FakeAudio.all.length;
    act(() => { ref.current!.pauseNarration(); });
    expect(reveal.pause).toHaveBeenCalled();
    expect(FakeAudio.all).toHaveLength(started);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false));
    expect(respond).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(respond).toHaveBeenCalledTimes(1);
  });
});
