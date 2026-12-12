import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';

// Player audio spec, task 3.1: the Player routes video and clips through one foreground, behind the gesture gate.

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

/** jsdom has no media playback: `play()` and `pause()` flip `paused` and fire the events a browser fires. */
const playing = new Set<HTMLMediaElement>();
const pausedDescriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'paused');

const line = { speakerId: 'ghost', text: 'Oh no. This party is a fire hazard.', audioUrl: '/clips/line.mp3' };
const scene = (extra: Partial<Step['node']> = {}): Step => ({
  sessionId: 'session-1', version: '1', ageGroupId: '6-9', players: [],
  node: { type: 'scene', id: 'door', title: 'The door', media: {}, characters: [], speakers: [], lines: [line], overlays: [], interaction: { type: 'continue' }, ...extra } as Step['node'],
});
const withVideo = (extra: Partial<Step['node']> = {}) => scene({ media: { video: { url: '/video/opening.mp4', onEnd: 'stop', skippable: true } }, ...extra });

let engine: Engine;
// One request object for the whole test: a new one would start a new session, which stops every sound by itself.
const start = { activityId: 'story', players: [] };
const mount = async (first: Step, props: Partial<Parameters<typeof Player>[0]> = {}) => {
  const next = scene({ id: 'hall', title: 'The hall' });
  engine = { startSession: vi.fn().mockResolvedValue(first), resumeSession: vi.fn(), respond: vi.fn().mockResolvedValue({ ...next, version: '2' }) };
  const view = render(<Player engine={engine} startRequest={start} {...props} />);
  await screen.findByRole('heading', { name: 'The door' });
  return view;
};
const videoOf = (container: HTMLElement) => container.querySelector('video')!;
/** The child presses play on the video's own controls: a gesture inside the Player, then the browser's play(). */
const childPlays = (video: HTMLVideoElement) => { fireEvent.pointerDown(video); act(() => { void video.play(); }); };
const clips = (src: string) => FakeAudio.all.filter((clip) => clip.src === src);

beforeEach(() => {
  FakeAudio.all = [];
  playing.clear();
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  Object.defineProperty(HTMLMediaElement.prototype, 'paused', { configurable: true, get(this: HTMLMediaElement) { return !playing.has(this); } });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    if (!playing.has(this)) { playing.add(this); this.dispatchEvent(new Event('play')); }
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    if (playing.delete(this)) this.dispatchEvent(new Event('pause'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (pausedDescriptor) Object.defineProperty(HTMLMediaElement.prototype, 'paused', pausedDescriptor);
});

describe('Player foreground audio', () => {
  it('narrates no line in a scene with an unclassified video, even after a gesture, and shows no narration controls', async () => {
    await mount(withVideo(), { initialGesture: true });
    await act(async () => { await Promise.resolve(); });
    expect(FakeAudio.all).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Replay line' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Narration (on|off)/ })).toBeNull();
    expect(screen.getByText(line.text)).toBeDefined();
  });

  it('keeps the video silent until a gesture: a play with no gesture is paused, a play from the child goes ahead', async () => {
    const { container } = await mount(withVideo());
    const video = videoOf(container);
    act(() => { void video.play(); });
    expect(video.paused).toBe(true);
    childPlays(video);
    expect(video.paused).toBe(false);
  });

  it('plays one voice at a time: Replay instruction stops the video, and playing the video stops the clip', async () => {
    const { container } = await mount(withVideo({ task: { text: 'Look at the door.', audioUrl: '/clips/task.mp3' } }));
    const video = videoOf(container);
    childPlays(video);
    fireEvent.click(screen.getByRole('button', { name: 'Replay instruction' }));
    const task = clips('/clips/task.mp3')[0]!;
    expect(video.paused).toBe(true);
    expect(task.play).toHaveBeenCalledTimes(1);
    expect(task.paused).toBe(false);
    childPlays(video);
    expect(video.paused).toBe(false);
    expect(task.paused).toBe(true);
  });

  it('does not narrate a reveal line over a video that stays on screen, and Next is available at once', async () => {
    await mount(withVideo({ interaction: { type: 'choices', options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], local: { correctId: 'yes', outcomes: { yes: { onCorrect: { line: { text: 'Here is why.', audioUrl: '/clips/why.mp3' } } } } } } as Step['node']['interaction'] }), { initialGesture: true });
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(clips('/clips/why.mp3')).toHaveLength(0);
    expect(screen.getByText('Here is why.')).toBeDefined();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('on mute pauses the video; a muted play shows the picture only, and unmuting pauses it rather than starting sound', async () => {
    const { container, rerender } = await mount(withVideo());
    const video = videoOf(container);
    childPlays(video);
    rerender(<Player engine={engine} startRequest={start} muted />);
    expect(video.paused).toBe(true);
    childPlays(video);
    expect(video.paused).toBe(false);
    rerender(<Player engine={engine} startRequest={start} muted={false} />);
    expect(video.paused).toBe(true);
    childPlays(video);
    expect(video.paused).toBe(false);
  });

  it('on mute stops the line clip, and unmuting starts nothing', async () => {
    const { rerender } = await mount(scene(), { initialGesture: true });
    await waitFor(() => expect(clips(line.audioUrl)).toHaveLength(1));
    const clip = clips(line.audioUrl)[0]!;
    expect(clip.paused).toBe(false);
    rerender(<Player engine={engine} startRequest={start} initialGesture muted />);
    expect(clip.paused).toBe(true);
    rerender(<Player engine={engine} startRequest={start} initialGesture muted={false} />);
    await act(async () => { await Promise.resolve(); });
    expect(FakeAudio.all.every((audio) => audio.paused)).toBe(true);
    expect(clip.play).toHaveBeenCalledTimes(1);
  });

  it('stops the line clip on a language change and starts nothing again', async () => {
    const { rerender } = await mount(scene(), { initialGesture: true });
    await waitFor(() => expect(clips(line.audioUrl)).toHaveLength(1));
    const clip = clips(line.audioUrl)[0]!;
    rerender(<Player engine={engine} startRequest={start} initialGesture locale="af" />);
    expect(clip.paused).toBe(true);
    await act(async () => { await Promise.resolve(); });
    expect(FakeAudio.all.filter((audio) => !audio.paused)).toHaveLength(0);
    expect(clip.play).toHaveBeenCalledTimes(1);
  });

  it('leaves a playing video playing on a language change', async () => {
    const { container, rerender } = await mount(withVideo());
    const video = videoOf(container);
    childPlays(video);
    rerender(<Player engine={engine} startRequest={start} locale="af" />);
    expect(video.paused).toBe(false);
    rerender(<Player engine={engine} startRequest={start} locale="af" secondLanguage="en" />);
    expect(video.paused).toBe(false);
  });

  it('at a scene boundary pauses the old video, and the next scene\'s line takes the foreground', async () => {
    const { container } = await mount(withVideo());
    const video = videoOf(container);
    childPlays(video);
    fireEvent.click(screen.getByRole('button', { name: 'Skip video' }));
    await screen.findByRole('heading', { name: 'The hall' });
    expect(video.paused).toBe(true);
    await waitFor(() => expect(clips(line.audioUrl)).toHaveLength(1));
    expect(clips(line.audioUrl)[0]!.paused).toBe(false);
  });
});
