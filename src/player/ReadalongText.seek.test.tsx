import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ReadalongText, wordsFromLineTimings } from './ReadalongText';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';

afterEach(cleanup);

const text = 'First second third';
const words = wordsFromLineTimings(text, [
  { word: 'First', startMs: 0, endMs: 400 }, { word: 'second', startMs: 500, endMs: 900 }, { word: 'third', startMs: 1000, endMs: 1400 },
]);
const buttons = () => screen.getAllByRole('button');

function line(onSeek = vi.fn(), elapsedMs?: number) {
  const view = render(<ReadalongText text={text} words={words} elapsedMs={elapsedMs} onSeek={onSeek} readingClassName="reading" />);
  return { view, onSeek };
}

describe('seek keyboard', () => {
  it('keeps the focused active word as the only tab stop when playback advances', () => {
    const { view } = line(vi.fn(), 100);
    buttons()[0]!.focus();
    view.rerender(<ReadalongText text={text} words={words} elapsedMs={600} onSeek={vi.fn()} readingClassName="reading" />);
    expect(document.activeElement).toBe(buttons()[0]);
    expect(buttons()[0]!.tabIndex).toBe(0);
    expect(buttons().filter((button) => button.tabIndex === 0)).toHaveLength(1);
  });  it('offers exactly one tab stop per line', () => {
    line();
    expect(buttons().filter((button) => button.tabIndex === 0)).toHaveLength(1);
  });

  it('moves focus right and left between words', () => {
    line();
    buttons()[0]!.focus();
    fireEvent.keyDown(buttons()[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons()[1]);
    fireEvent.keyDown(buttons()[1]!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(buttons()[0]);
  });

  it('does not wrap past the first or last word', () => {
    line();
    buttons()[0]!.focus();
    fireEvent.keyDown(buttons()[0]!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(buttons()[0]);
    buttons()[2]!.focus();
    fireEvent.keyDown(buttons()[2]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons()[2]);
  });

  it('keeps one tab stop after focus moves', () => {
    line();
    buttons()[0]!.focus();
    fireEvent.keyDown(buttons()[0]!, { key: 'ArrowRight' });
    const stops = buttons().filter((button) => button.tabIndex === 0);
    expect(stops).toEqual([buttons()[1]]);
  });

  it('seeks once with the word start on Enter', () => {
    const { onSeek } = line();
    fireEvent.keyDown(buttons()[1]!, { key: 'Enter' });
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(500);
  });

  it('seeks once with the word start on Space, without a second click', () => {
    const { onSeek } = line();
    fireEvent.keyDown(buttons()[2]!, { key: ' ' });
    fireEvent.keyUp(buttons()[2]!, { key: ' ' });
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(1000);
  });

  it('seeks on click with the word start', () => {
    const { onSeek } = line();
    fireEvent.click(buttons()[0]!);
    expect(onSeek).toHaveBeenCalledWith(0);
  });
});

describe('seek accessibility', () => {
  it('names each button by its word and leaves it out of any live region', () => {
    line();
    expect(buttons().map((button) => button.getAttribute('aria-label') ?? button.textContent)).toEqual(['First', 'second', 'third']);
    buttons().forEach((button) => {
      expect(screen.getByRole('button', { name: button.textContent! })).toBe(button);
      expect(button.closest('[aria-live]')).toBeNull();
      expect(button.getAttribute('aria-live')).toBeNull();
    });
  });
});

const timed: Step = {
  sessionId: 's1', version: '1', ageGroupId: '6-9', players: [], canGoBack: false, progress: { done: 0, total: 1 },
  node: {
    type: 'scene', id: 'gate', title: 'At the gate', media: { imageUrl: '/gate.webp', alt: 'A friendly gate' }, characters: [], speakers: [],
    lines: [{ speakerId: 'narrator', text, audioUrl: '/en.mp3', wordTimings: [
      { word: 'First', startMs: 0, endMs: 400 }, { word: 'second', startMs: 500, endMs: 900 }, { word: 'third', startMs: 1000, endMs: 1400 },
    ] }],
    overlays: [], interaction: { type: 'continue' },
  },
};

describe('announcer', () => {
  it('keeps its text when the highlight moves and on seek', async () => {
    class Sound {
      currentTime = 0; duration = Number.NaN; paused = true; src: string;
      onplay?: () => void; ontimeupdate?: () => void;
      pause = vi.fn(); play = vi.fn().mockResolvedValue(undefined);
      constructor(src: string) { this.src = src; sounds.push(this); }
    }
    const sounds: Sound[] = [];
    vi.stubGlobal('Audio', Sound);
    vi.stubGlobal('requestAnimationFrame', undefined);
    try {
      const engine: Engine = { startSession: vi.fn().mockResolvedValue(timed), resumeSession: vi.fn(), respond: vi.fn() };
      const { container } = render(<Player engine={engine} startRequest={{ activityId: 'story', players: [] }} initialGesture />);
      await screen.findByText('At the gate');
      await vi.waitFor(() => expect(sounds.length).toBeGreaterThan(0));
      const announcer = () => container.querySelector('[aria-live="polite"]')!;
      const before = announcer().textContent;
      expect(before).toContain(text);
      const sound = sounds[0]!;
      const { act } = await import('@testing-library/react');
      act(() => { sound.onplay?.(); });
      sound.currentTime = 0.6;
      act(() => { sound.ontimeupdate?.(); });
      expect(announcer().textContent).toBe(before);
      fireEvent.click(screen.getByRole('button', { name: 'third' }));
      expect(announcer().textContent).toBe(before);
      expect(container.querySelectorAll('[aria-live]')).toHaveLength(1);
    } finally { vi.unstubAllGlobals(); }
  });
});
