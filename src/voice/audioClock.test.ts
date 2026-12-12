import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAudioClock } from './audioClock';

let callbacks: Map<number, FrameRequestCallback>;
let nextId: number;
const cancel = vi.fn((id: number) => { callbacks.delete(id); });

/** Runs every callback queued so far, once. Callbacks queued while running wait for the next step. */
function step() {
  const due = [...callbacks.values()];
  callbacks.clear();
  due.forEach((callback) => callback(0));
}

beforeEach(() => {
  callbacks = new Map();
  nextId = 1;
  cancel.mockClear();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callbacks.set(nextId, callback); return nextId++; });
  vi.stubGlobal('cancelAnimationFrame', cancel);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('startAudioClock', () => {
  it('calls onFrame once per animation frame and reads time only from the caller', () => {
    const audio = { currentTime: 0 };
    const seen: number[] = [];
    startAudioClock(() => seen.push(audio.currentTime));
    expect(seen).toEqual([]);
    audio.currentTime = 0.25;
    step();
    audio.currentTime = 0.5;
    step();
    step();
    expect(seen).toEqual([0.25, 0.5, 0.5]);
  });

  it('does not call onFrame when only wall-clock time passes', () => {
    vi.useFakeTimers();
    try {
      // Fake timers replace rAF; keep frame delivery under the test's explicit step() control.
      vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callbacks.set(nextId, callback); return nextId++; });
      vi.stubGlobal('cancelAnimationFrame', cancel);
      const onFrame = vi.fn();
      const stop = startAudioClock(onFrame);
      vi.advanceTimersByTime(10_000);
      expect(onFrame).not.toHaveBeenCalled();
      expect(callbacks.size).toBe(1);
      stop();
      expect(callbacks.size).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it('stops scheduling frames and cancels the pending one when stopped', () => {
    const onFrame = vi.fn();
    const stop = startAudioClock(onFrame);
    step();
    expect(onFrame).toHaveBeenCalledTimes(1);
    stop();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(callbacks.size).toBe(0);
    step();
    expect(onFrame).toHaveBeenCalledTimes(1);
  });

  it('does not run a frame that was already due when it is stopped', () => {
    const onFrame = vi.fn();
    const stop = startAudioClock(onFrame);
    const due = [...callbacks.values()];
    stop();
    due.forEach((callback) => callback(0));
    expect(onFrame).not.toHaveBeenCalled();
    expect(callbacks.size).toBe(0);
  });

  it('does nothing without requestAnimationFrame, and stopping is safe', () => {
    vi.stubGlobal('requestAnimationFrame', undefined);
    const onFrame = vi.fn();
    const stop = startAudioClock(onFrame);
    expect(onFrame).not.toHaveBeenCalled();
    expect(() => stop()).not.toThrow();
    expect(callbacks.size).toBe(0);
  });
});
