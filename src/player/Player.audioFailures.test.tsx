import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';

// Player audio spec, task 3.2: failed and blocked sources, release of media, and one context for interaction tones.

/** A clip whose play() result each test chooses. */
class FakeAudio {
  static all: FakeAudio[] = [];
  static nextPlay: () => Promise<void> = () => Promise.resolve();
  currentTime = 0;
  duration = Number.NaN;
  paused = true;
  onplay?: (() => void) | null;
  onpause?: (() => void) | null;
  onended?: (() => void) | null;
  onerror?: (() => void) | null;
  ontimeupdate?: (() => void) | null;
  play = vi.fn(() => { const result = FakeAudio.nextPlay(); this.paused = false; return result; });
  pause = vi.fn(() => { this.paused = true; });
  removeAttribute = vi.fn();
  load = vi.fn();
  constructor(public src: string) { FakeAudio.all.push(this); }
}
const blocked = () => Promise.reject(new DOMException('No gesture', 'NotAllowedError'));
const failed = () => Promise.reject(new DOMException('Bad file', 'NotSupportedError'));
const clips = (src: string) => FakeAudio.all.filter((clip) => clip.src === src);

const scene = (extra: Partial<Step['node']> = {}): Step => ({
  sessionId: 'session-1', version: '1', ageGroupId: '6-9', players: [],
  node: { type: 'scene', id: 'door', title: 'The door', media: {}, characters: [], speakers: [], lines: [{ speakerId: 'ghost', text: 'The door is shut.', audioUrl: '/clips/line.mp3' }], overlays: [], interaction: { type: 'continue' }, ...extra } as Step['node'],
});
const video = { url: '/video/opening.mp4', onEnd: 'stop' as const, skippable: true };
const revealChoices = { type: 'choices', options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], local: { correctId: 'yes', outcomes: { yes: { onCorrect: { line: { text: 'Here is why.', audioUrl: '/clips/why.mp3' } } } } } } as Step['node']['interaction'];

const start = { activityId: 'story', players: [] };
let engine: Engine;
const mount = async (first: Step, props: Partial<Parameters<typeof Player>[0]> = {}) => {
  engine = { startSession: vi.fn().mockResolvedValue(first), resumeSession: vi.fn(), respond: vi.fn().mockResolvedValue({ ...scene({ id: 'hall', title: 'The hall', lines: [{ speakerId: 'ghost', text: 'The hall.' }] }), version: '2' }) };
  const view = render(<Player engine={engine} startRequest={start} {...props} />);
  await screen.findByRole('heading', { name: 'The door' });
  return view;
};

beforeEach(() => {
  FakeAudio.all = [];
  FakeAudio.nextPlay = () => Promise.resolve();
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('speechSynthesis', { speak: vi.fn(), cancel: vi.fn(), getVoices: () => [] });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('a failed video', () => {
  it('is replaced by the scene picture and a readable notice; Skip and Next stay usable, and nothing tries it again', async () => {
    const { container } = await mount(scene({ media: { video, imageUrl: '/img/hall.jpg', alt: 'The front hall' } }), { initialGesture: true });
    const element = container.querySelector('video')!;
    const load = vi.mocked(HTMLMediaElement.prototype.load);
    // The element leaves the page, and its release runs a microtask later.
    await act(async () => { fireEvent.error(element); await Promise.resolve(); });
    expect(screen.getByRole('status').textContent).toContain('The video could not play.');
    expect(container.querySelector('video')).toBeNull();
    expect(screen.getByRole('img', { name: 'The front hall' })).toBeDefined();
    // The failed element is released, not reloaded: no play and no new video element.
    expect(element.hasAttribute('src')).toBe(false);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    const loadsAfterRelease = load.mock.calls.length;
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(load.mock.calls.length).toBe(loadsAfterRelease);
    expect(container.querySelector('video')).toBeNull();
    expect((screen.getByRole('button', { name: 'Skip video' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { name: 'The hall' });
    expect(screen.queryByText('The video could not play.', { exact: false })).toBeNull();
  });

  it('keeps the choices usable', async () => {
    const { container } = await mount(scene({ media: { video }, interaction: { type: 'choices', options: [{ id: 'a', label: 'Open the door' }, { id: 'b', label: 'Stay inside' }] } as Step['node']['interaction'] }), { initialGesture: true });
    act(() => { fireEvent.error(container.querySelector('video')!); });
    expect(screen.getByText('The video could not play.', { exact: false })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Open the door' }));
    await waitFor(() => expect(engine.respond).toHaveBeenCalledTimes(1));
  });

  it('asks only for metadata until it is played', async () => {
    const { container } = await mount(scene({ media: { video } }));
    expect(container.querySelector('video')!.getAttribute('preload')).toBe('metadata');
  });

  it('keeps its source under StrictMode, which detaches and re-attaches the ref on mount, and still releases it on leaving', async () => {
    engine = { startSession: vi.fn().mockResolvedValue(scene({ media: { video } })), resumeSession: vi.fn(), respond: vi.fn().mockResolvedValue({ ...scene({ id: 'hall', title: 'The hall', lines: [] }), version: '2' }) };
    const { container } = render(<StrictMode><Player engine={engine} startRequest={start} /></StrictMode>);
    await screen.findByRole('heading', { name: 'The door' });
    await act(async () => { await Promise.resolve(); });
    const element = container.querySelector('video')!;
    expect(element.getAttribute('src')).toBe('/video/opening.mp4');
    fireEvent.click(screen.getByRole('button', { name: 'Skip video' }));
    await screen.findByRole('heading', { name: 'The hall' });
    expect(element.hasAttribute('src')).toBe(false);
  });

  it('releases its source when it leaves the page', async () => {
    const { container } = await mount(scene({ media: { video } }));
    const element = container.querySelector('video')!;
    expect(element.getAttribute('src')).toBe('/video/opening.mp4');
    fireEvent.click(screen.getByRole('button', { name: 'Skip video' }));
    await screen.findByRole('heading', { name: 'The hall' });
    expect(element.hasAttribute('src')).toBe(false);
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalled();
  });
});

describe('the reveal line', () => {
  it('blocked: is not failed, keeps Next usable, offers Play, and plays again only when Play is pressed', async () => {
    await mount(scene({ lines: [], interaction: revealChoices }), { initialGesture: true });
    FakeAudio.nextPlay = blocked;
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    const play = await screen.findByRole('button', { name: 'Play' });
    const clip = clips('/clips/why.mp3')[0]!;
    expect(clip.play).toHaveBeenCalledTimes(1);
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(clip.play).toHaveBeenCalledTimes(1);
    FakeAudio.nextPlay = () => Promise.resolve();
    fireEvent.click(play);
    expect(clip.play).toHaveBeenCalledTimes(2);
    expect(clips('/clips/why.mp3')).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Play' })).toBeNull());
  });

  it('blocked and then failed: the Play control goes, and Next stays usable', async () => {
    await mount(scene({ lines: [], interaction: revealChoices }), { initialGesture: true });
    FakeAudio.nextPlay = blocked;
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await screen.findByRole('button', { name: 'Play' });
    act(() => { clips('/clips/why.mp3')[0]!.onerror?.(); });
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
    expect(clips('/clips/why.mp3')[0]!.play).toHaveBeenCalledTimes(1);
  });

  it('failed: stays silent with its text, offers no Play, and is not tried again', async () => {
    await mount(scene({ lines: [], interaction: revealChoices }), { initialGesture: true });
    FakeAudio.nextPlay = failed;
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(screen.getByText('Here is why.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
    expect(clips('/clips/why.mp3')).toHaveLength(1);
    expect(clips('/clips/why.mp3')[0]!.play).toHaveBeenCalledTimes(1);
    expect(speechSynthesis.speak).not.toHaveBeenCalled();
  });

  it('is released when the child moves on', async () => {
    await mount(scene({ lines: [], interaction: revealChoices }), { initialGesture: true });
    FakeAudio.nextPlay = () => new Promise<void>(() => { /* still playing */ });
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    const clip = clips('/clips/why.mp3')[0]!;
    fireEvent.click(screen.getByRole('button', { name: 'Continue without audio' }));
    expect(clip.pause).toHaveBeenCalled();
    expect(clip.removeAttribute).toHaveBeenCalledWith('src');
    expect(clip.load).toHaveBeenCalled();
  });
});

describe('the line clip', () => {
  it('blocked: offers Play and tries again only when Play is pressed', async () => {
    FakeAudio.nextPlay = blocked;
    await mount(scene(), { initialGesture: true });
    const play = await screen.findByRole('button', { name: 'Play' });
    const clip = clips('/clips/line.mp3')[0]!;
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(clip.play).toHaveBeenCalledTimes(1);
    FakeAudio.nextPlay = () => Promise.resolve();
    fireEvent.click(play);
    expect(clip.play).toHaveBeenCalledTimes(2);
    expect(clips('/clips/line.mp3')).toHaveLength(1);
  });

  it('failed: stays silent with its text, offers no Play, and is not tried again', async () => {
    FakeAudio.nextPlay = failed;
    await mount(scene(), { initialGesture: true });
    await waitFor(() => expect(clips('/clips/line.mp3')[0]?.play).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(screen.getAllByText('The door is shut.', { exact: false }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
    expect(clips('/clips/line.mp3')).toHaveLength(1);
    expect(clips('/clips/line.mp3')[0]!.play).toHaveBeenCalledTimes(1);
    expect(speechSynthesis.speak).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('releases the task clip and the line clip when the Player unmounts', async () => {
    FakeAudio.nextPlay = () => new Promise<void>(() => { /* still playing */ });
    const { unmount } = await mount(scene({ task: { text: 'Listen.', audioUrl: '/clips/task.mp3' } }), { initialGesture: true });
    await waitFor(() => expect(clips('/clips/task.mp3')).toHaveLength(1));
    const task = clips('/clips/task.mp3')[0]!;
    unmount();
    expect(task.removeAttribute).toHaveBeenCalledWith('src');
    expect(task.load).toHaveBeenCalled();
  });
});

describe('interaction tones', () => {
  class FakeContext {
    static made: FakeContext[] = [];
    state: 'running' | 'suspended' | 'closed' = 'suspended';
    currentTime = 0;
    destination = {};
    resume = vi.fn(() => { this.state = 'running'; return Promise.resolve(); });
    close = vi.fn(() => { this.state = 'closed'; return Promise.resolve(); });
    createOscillator = vi.fn(() => ({ type: 'sine', frequency: { value: 0 }, connect: (node: unknown) => node, start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), onended: null }));
    createGain = vi.fn(() => ({ gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: (node: unknown) => node, disconnect: vi.fn() }));
    constructor() { FakeContext.made.push(this); }
  }
  const practice = () => scene({ lines: [], interaction: { type: 'choices', options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], local: { correctId: 'yes' } } as Step['node']['interaction'] });

  it('use one context, created on the first tone, resumed from the tap, and closed on unmount', async () => {
    FakeContext.made = [];
    vi.stubGlobal('AudioContext', FakeContext);
    const { unmount } = await mount(practice(), { initialGesture: true });
    expect(FakeContext.made).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(FakeContext.made).toHaveLength(1);
    const context = FakeContext.made[0]!;
    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(context.createOscillator).toHaveBeenCalledTimes(2);
    expect(context.close).not.toHaveBeenCalled();
    unmount();
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it('make no context and no tone while muted', async () => {
    FakeContext.made = [];
    vi.stubGlobal('AudioContext', FakeContext);
    await mount(practice(), { initialGesture: true, muted: true });
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(FakeContext.made).toHaveLength(0);
  });
});
