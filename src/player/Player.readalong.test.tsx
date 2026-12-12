import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fc from 'fast-check';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';

class FakeAudio {
  static all: FakeAudio[] = [];
  currentTime = 0;
  duration = Number.NaN;
  onplay?: () => void;
  onpause?: () => void;
  onended?: () => void;
  onerror?: () => void;
  ontimeupdate?: () => void;
  pause = vi.fn();
  play = vi.fn().mockResolvedValue(undefined);
  constructor(public src: string) { FakeAudio.all.push(this); }
}

let frames: Map<number, FrameRequestCallback>;
let frameId: number;
const cancelFrame = vi.fn((id: number) => { frames.delete(id); });
/** Runs every callback queued so far, once. */
function stepFrame() {
  const due = [...frames.values()];
  frames.clear();
  act(() => { due.forEach((callback) => callback(0)); });
}

const timed: Step = {
  sessionId: 's1', version: '1', ageGroupId: '6-9', players: [], canGoBack: false, progress: { done: 0, total: 1 },
  node: {
    type: 'scene', id: 'gate', title: 'At the gate', media: { imageUrl: '/gate.webp', alt: 'A friendly gate' }, characters: [], speakers: [],
    lines: [{ speakerId: 'narrator', text: 'First second third', audioUrl: '/en.mp3', wordTimings: [
      { word: 'First', startMs: 0, endMs: 400 }, { word: 'second', startMs: 500, endMs: 900 }, { word: 'third', startMs: 1000, endMs: 1400 },
    ] }],
    overlays: [], interaction: { type: 'continue' },
  },
};

async function renderPlaying() {
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(timed), resumeSession: vi.fn(), respond: vi.fn() };
  const view = render(<Player engine={engine} startRequest={{ activityId: 'story', players: [] }} initialGesture />);
  await screen.findByText('At the gate');
  await waitFor(() => expect(FakeAudio.all.length).toBeGreaterThan(0));
  const sound = FakeAudio.all[0]!;
  const reading = () => view.container.querySelector('[class*="readingWord"]')?.textContent ?? null;
  return { view, sound, reading };
}

beforeEach(() => {
  FakeAudio.all = [];
  frames = new Map();
  frameId = 1;
  cancelFrame.mockClear();
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(frameId, callback); return frameId++; });
  vi.stubGlobal('cancelAnimationFrame', cancelFrame);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('clock and highlight', () => {
  it('moves the highlight with the audio currentTime on each frame, with no timeupdate', async () => {
    const { sound, reading } = await renderPlaying();
    act(() => { sound.onplay?.(); });
    expect(reading()).toBe('First');
    sound.currentTime = 0.6;
    stepFrame();
    expect(reading()).toBe('second');
    sound.currentTime = 1.1;
    stepFrame();
    expect(reading()).toBe('third');
    sound.currentTime = 0.45;
    stepFrame();
    expect(reading()).toBeNull();
  });

  it('keeps the highlight where it is when only wall-clock time passes', async () => {
    const { sound, reading } = await renderPlaying();
    act(() => { sound.onplay?.(); });
    sound.currentTime = 0.6;
    stepFrame();
    expect(reading()).toBe('second');
    vi.useFakeTimers();
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(reading()).toBe('second');
    stepFrame();
    expect(reading()).toBe('second');
  });

  it.each([
    ['pause', (sound: FakeAudio) => sound.onpause?.()],
    ['end', (sound: FakeAudio) => sound.onended?.()],
    ['error', (sound: FakeAudio) => sound.onerror?.()],
  ])('stops the frame loop and clears the highlight on %s', async (_name, finish) => {
    const { sound, reading } = await renderPlaying();
    act(() => { sound.onplay?.(); });
    sound.currentTime = 0.6;
    stepFrame();
    expect(reading()).toBe('second');
    expect(frames.size).toBe(1);
    act(() => { finish(sound); });
    expect(frames.size).toBe(0);
    expect(cancelFrame).toHaveBeenCalled();
    expect(reading()).toBeNull();
    sound.currentTime = 1.1;
    stepFrame();
    expect(reading()).toBeNull();
  });

  it('stops the frame loop when the Player unmounts', async () => {
    const { view, sound } = await renderPlaying();
    act(() => { sound.onplay?.(); });
    expect(frames.size).toBe(1);
    view.unmount();
    expect(frames.size).toBe(0);
    expect(cancelFrame).toHaveBeenCalled();
  });

  it('falls back to timeupdate without requestAnimationFrame', async () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    const { sound, reading } = await renderPlaying();
    act(() => { sound.onplay?.(); });
    expect(frames.size).toBe(0);
    sound.currentTime = 1.1;
    act(() => { sound.ontimeupdate?.(); });
    expect(reading()).toBe('third');
  });

  it('updates from timeupdate too while the frame loop runs', async () => {
    const { sound, reading } = await renderPlaying();
    act(() => { sound.onplay?.(); });
    sound.currentTime = 0.6;
    act(() => { sound.ontimeupdate?.(); });
    expect(reading()).toBe('second');
  });

  // jsdom does not apply media queries, so this reads the stylesheet source instead of computing styles.
  it('removes the highlight transition and animation under prefers-reduced-motion', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/player/Player.module.css'), 'utf8');
    const blocks = [...css.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([^{}]*\{[^{}]*\}[^{}]*)\}/g)].map((match) => match[1]!);
    const block = blocks.find((body) => /\.readingWord\s*\{[^}]*\}/.test(body));
    expect(block).toBeDefined();
    const rule = /\.readingWord\s*\{([^}]*)\}/.exec(block!)![1]!;
    expect(rule).toMatch(/transition:\s*none/);
    expect(rule).toMatch(/animation:\s*none/);
  });
  it('styles the active seek word so the global button rule and inherit do not override the read-along colours', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/player/Player.module.css'), 'utf8');
    expect(css).toMatch(/\.dialogue \.seekWord:not\(\.readingWord\)\s*\{[^}]*color:\s*inherit/);
    expect(css).not.toMatch(/\.dialogue \.seekWord\s*\{[^}]*color:\s*inherit/);
    const active = /\.dialogue \.seekWord\.readingWord\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(active).toContain('--mp-read-text');
    expect(active).toContain('--mp-read-bg');
    expect(css).toMatch(/forced-colors:\s*active\)\s*\{[^@]*\.dialogue \.seekWord\.readingWord\s*\{[^}]*Highlight/);
  });

});
describe('seek', () => {
  type Seekable = FakeAudio & { paused: boolean };
  const wordButtons = () => screen.queryAllByRole('button').filter((button) => ['First', 'second', 'third'].includes(button.textContent ?? ''));
  async function renderStep(step: Step, props: { muted?: boolean } = {}) {
    const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond: vi.fn() };
    const view = render(<Player engine={engine} startRequest={{ activityId: 'story', players: [] }} initialGesture {...props} />);
    await screen.findByText('At the gate');
    return { engine, view };
  }

  // Property 5: Seek never produces an Answer. Validates: Requirements 4.1, 4.3
  // 30 property runs each mount the whole Player, which costs ~7s locally — over Vitest's 5s default
  // on a loaded machine. Vitest cannot cancel fast-check's loop on timeout, so orphaned runs keep
  // rendering into the shared document and break the later tests in this block too. Two guards:
  // budget the time the property needs, and have fast-check interrupt itself first, so the loop is
  // always stopped by something that can actually stop it. Measured with both lowered to force the
  // timeout: 1 failure instead of 5.
  it('never answers or changes the node, line or interaction for any clicks and key presses', async () => {
    const action = fc.oneof(
      fc.record({ kind: fc.constant('click' as const), word: fc.integer({ min: 0, max: 2 }) }),
      fc.record({ kind: fc.constant('key' as const), word: fc.integer({ min: 0, max: 2 }), key: fc.constantFrom('ArrowLeft', 'ArrowRight', 'Enter', ' ') }),
    );
    await fc.assert(fc.asyncProperty(fc.array(action, { maxLength: 12 }), async (actions) => {
      FakeAudio.all = [];
      const { engine, view } = await renderStep(timed);
      await waitFor(() => expect(FakeAudio.all.length).toBeGreaterThan(0));
      const snapshot = () => { const words = wordButtons(); return [screen.getByText('At the gate').textContent, view.container.querySelector('p:not([aria-live])')?.textContent, screen.queryAllByRole('button').filter((button) => !words.includes(button)).map((button) => button.textContent)]; };
      const before = snapshot();
      for (const step of actions) {
        const target = wordButtons()[step.word]!;
        if (step.kind === 'click') fireEvent.click(target);
        else { fireEvent.keyDown(target, { key: step.key }); if (step.key === ' ') fireEvent.keyUp(target, { key: ' ' }); }
      }
      try {
        expect(engine.respond).not.toHaveBeenCalled();
        expect(snapshot()).toEqual(before);
      } finally {
        // Unmount even when the assertion fails, so one bad run cannot pollute the next.
        view.unmount();
      }
    }), { numRuns: 30, interruptAfterTimeLimit: 15_000, markInterruptAsFailure: true });
  }, 20_000);

  it('does not expose seek buttons after the clip ends when its timing does not fit the clip duration', async () => {
    const { sound } = await renderPlaying();
    sound.duration = 1;
    sound.currentTime = 0.2;
    act(() => { sound.onplay?.(); });
    expect(wordButtons()).toHaveLength(0);
    act(() => { sound.onended?.(); });
    expect(wordButtons()).toHaveLength(0);
    expect(screen.getByText('First second third')).toBeDefined();
  });
  it('sets currentTime to startMs/1000 and plays when the clip is paused', async () => {
    const { sound } = await renderPlaying();
    (sound as Seekable).paused = true;
    sound.play.mockClear();
    fireEvent.click(await screen.findByRole('button', { name: 'second' }));
    expect(sound.currentTime).toBe(0.5);
    expect(sound.play).toHaveBeenCalledTimes(1);
  });

  it('sets currentTime but does not call play when the clip is already playing', async () => {
    const { sound } = await renderPlaying();
    (sound as Seekable).paused = false;
    sound.play.mockClear();
    fireEvent.click(await screen.findByRole('button', { name: 'third' }));
    expect(sound.currentTime).toBe(1);
    expect(sound.play).not.toHaveBeenCalled();
  });

  it('offers no seekable words while muted', async () => {
    await renderStep(timed, { muted: true });
    expect(wordButtons()).toHaveLength(0);
  });

  it('offers no seekable words when the line has no recorded clip', async () => {
    const line = { ...timed.node.lines[0]!, audioUrl: undefined };
    await renderStep({ ...timed, node: { ...timed.node, lines: [line] } } as Step);
    expect(wordButtons()).toHaveLength(0);
  });

  it('removes the seekable words after a clip error', async () => {
    const { sound } = await renderPlaying();
    expect(wordButtons()).toHaveLength(3);
    act(() => { sound.onerror?.(); });
    expect(wordButtons()).toHaveLength(0);
  });
});
