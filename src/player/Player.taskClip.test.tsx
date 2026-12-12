import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';
// Player audio decision O16 (decided 3 December 2026, Player #78): after a gesture, a `lines: []` scene plays its task clip
// automatically while narration is on and the Player is unmuted. With no clip the task text is silent. Nothing else plays,
// and Replay instruction stays available. Synthetic Steps; invented wording and media.

class FakeAudio {
  static all: FakeAudio[] = [];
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
  play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  removeAttribute = vi.fn();
  load = vi.fn();
  constructor(public src: string) { FakeAudio.all.push(this); }
}
class FakeUtterance {
  lang = '';
  pitch = 1;
  rate = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}
const speak = vi.fn();
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const sources = () => FakeAudio.all.map((clip) => clip.src);

const silentScene = (id: string, task: { text: string; audioUrl?: string } | undefined, ageGroupId = '6-9'): Step => ({
  sessionId: 'session', version: `${id}:1`, ageGroupId, players: [], presentation: { requires: ['speakers.bound@1'] },
  node: {
    type: 'scene', id, title: `The ${id} room`, media: { imageUrl: '/room.webp', alt: 'A room' }, characters: [],
    speakers: [{ id: 'owl', name: 'Owl', colour: '#6D46C5' }], lines: [], overlays: [],
    ...(task ? { task: { ...task, speakerId: 'owl' } } : {}),
    interaction: { type: 'choices', options: [{ id: 'lamp', label: 'The lamp' }, { id: 'rug', label: 'The rug' }] },
  },
} as Step);
const withTaskClip = (id = 'hall', ageGroupId?: string) => silentScene(id, { text: 'Which one gives light?', audioUrl: `/${id}-task.mp3` }, ageGroupId);

function mount(first: Step, props: Partial<Parameters<typeof Player>[0]> = {}, respond: Engine['respond'] = vi.fn()) {
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(first), resumeSession: vi.fn(), respond };
  const view = render(<Player engine={engine} startRequest={{ activityId: 'synthetic', players: [] }} {...props} />);
  return { engine, view };
}

beforeEach(() => {
  FakeAudio.all = [];
  speak.mockReset();
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn(), getVoices: () => [] });
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('task clip on a lines: [] scene (O16)', () => {
  it('waits past 25 seconds for active audio to end, then reminds once', async () => {
    vi.useFakeTimers();
    mount(withTaskClip(), { initialGesture: true });
    await settle();
    expect(sources()).toEqual(['/hall-task.mp3']);
    act(() => { vi.advanceTimersByTime(25_000); });
    expect(sources()).toEqual(['/hall-task.mp3']);
    act(() => { FakeAudio.all[0]!.onended?.(); });
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(sources()).toEqual(['/hall-task.mp3', '/hall-task.mp3']);
    act(() => { FakeAudio.all[1]!.onended?.(); vi.advanceTimersByTime(30_000); });
    expect(sources()).toHaveLength(2);
  });

  it('waits for a gesture, then plays the task clip once and nothing else', async () => {
    mount(withTaskClip());
    await screen.findByRole('heading', { name: 'The hall room' });
    await settle();
    expect(sources()).toEqual([]);
    fireEvent.pointerDown(screen.getByRole('region', { name: 'Story player' }));
    await waitFor(() => expect(sources()).toEqual(['/hall-task.mp3']));
    act(() => { FakeAudio.all[0]!.onended?.(); });
    fireEvent.keyDown(screen.getByRole('region', { name: 'Story player' }));
    await settle();
    expect(sources()).toEqual(['/hall-task.mp3']);
    expect(speak).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Replay line' })).toBeNull();
  });

  it('does not auto-play with narration off, and plays when the child turns Narration on', async () => {
    mount(withTaskClip('hall', '10-12'), { initialGesture: true });
    await screen.findByRole('heading', { name: 'The hall room' });
    await settle();
    expect(sources()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Narration off' }));
    await waitFor(() => expect(sources()).toEqual(['/hall-task.mp3']));
  });

  it('plays nothing while muted, offers no Replay instruction, and a mute stops a playing clip', async () => {
    const { view } = mount(withTaskClip(), { initialGesture: true, muted: true });
    await screen.findByRole('heading', { name: 'The hall room' });
    await settle();
    expect(sources()).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Replay instruction' })).toBeNull();

    cleanup();
    FakeAudio.all = [];
    const second = mount(withTaskClip(), { initialGesture: true });
    await waitFor(() => expect(sources()).toEqual(['/hall-task.mp3']));
    const clip = FakeAudio.all[0]!;
    expect(clip.paused).toBe(false);
    second.view.rerender(<Player engine={second.engine} startRequest={{ activityId: 'synthetic', players: [] }} initialGesture muted />);
    await settle();
    expect(clip.pause).toHaveBeenCalled();
    expect(clip.paused).toBe(true);
    expect(view).toBeDefined();
  });

  it('stops the task clip when the scene changes, and the next scene plays only its own task clip', async () => {
    const respond = vi.fn().mockResolvedValue(withTaskClip('study'));
    mount(withTaskClip(), { initialGesture: true }, respond);
    await waitFor(() => expect(sources()).toEqual(['/hall-task.mp3']));
    const first = FakeAudio.all[0]!;
    fireEvent.click(screen.getByRole('button', { name: /The rug/ }));
    await screen.findByRole('heading', { name: 'The study room' });
    await waitFor(() => expect(sources()).toEqual(['/hall-task.mp3', '/study-task.mp3']));
    expect(first.pause).toHaveBeenCalled();
    expect(first.paused).toBe(true);
  });

  it('shows a task with no clip as silent text: no clip, no synthesised speech, no description, no Replay instruction', async () => {
    mount(silentScene('hall', { text: 'Which one gives light?' }), { initialGesture: true });
    expect(await screen.findByText('Which one gives light?')).toBeDefined();
    await settle();
    expect(sources()).toEqual([]);
    expect(speak).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Replay instruction' })).toBeNull();
    expect(screen.queryByText('Narrator')).toBeNull();
  });

  it('keeps Replay instruction: it plays the task clip again after the automatic play, without a second automatic start', async () => {
    mount(withTaskClip(), { initialGesture: true });
    await waitFor(() => expect(sources()).toEqual(['/hall-task.mp3']));
    act(() => { FakeAudio.all[0]!.onended?.(); });
    fireEvent.click(screen.getByRole('button', { name: 'Replay instruction' }));
    await waitFor(() => expect(sources()).toEqual(['/hall-task.mp3', '/hall-task.mp3']));
    await settle();
    expect(sources()).toHaveLength(2);
  });

  it('leaves a scene with lines as before: the task clip first, then its lines', async () => {
    const spoken = withTaskClip();
    (spoken.node as { lines: { speakerId: string; text: string; audioUrl?: string }[] }).lines = [{ speakerId: 'owl', text: 'Hoo.', audioUrl: '/hoo.mp3' }];
    mount(spoken, { initialGesture: true });
    await waitFor(() => expect(sources()).toEqual(['/hall-task.mp3']));
    act(() => { FakeAudio.all[0]!.onended?.(); });
    await waitFor(() => expect(sources()).toEqual(['/hall-task.mp3', '/hoo.mp3']));
  });
});
