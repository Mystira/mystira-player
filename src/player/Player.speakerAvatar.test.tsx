import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';
// Yolandi's desktop run, P6: when the line passes to another speaker, the speaker box changed only the src of one picture
// element, and the browser kept painting the previous speaker's face until the new picture loaded. A new speaker must get
// a new element. Synthetic Step; invented names and pictures.

const step: Step = {
  sessionId: 'session', version: 'talk:1', ageGroupId: '10-12', players: [],
  node: {
    type: 'scene', id: 'talk', title: 'The hall', media: { imageUrl: '/hall.webp', alt: 'A hall' }, characters: [],
    speakers: [
      { id: 'owl', name: 'Owl', colour: '#6D46C5', avatarUrl: '/owl.png' },
      { id: 'fox', name: 'Fox', colour: '#2F7D5B', avatarUrl: '/fox.png' },
    ],
    lines: [
      { speakerId: 'owl', text: 'First line.' },
      { speakerId: 'owl', text: 'Second line.' },
      { speakerId: 'fox', text: 'Third line.' },
    ],
    overlays: [], interaction: { type: 'continue' },
  },
};
const avatar = () => document.querySelector<HTMLImageElement>('img[src="/owl.png"], img[src="/fox.png"]');
const nextSentence = async () => { fireEvent.click(screen.getByRole('button', { name: 'Next sentence' })); await act(async () => { await Promise.resolve(); }); };

beforeEach(() => {
  vi.stubGlobal('speechSynthesis', { speak: vi.fn(), cancel: vi.fn(), getVoices: () => [] });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('gives a new speaker a new picture element, and keeps the element while the same speaker goes on', async () => {
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond: vi.fn() };
  render(<Player engine={engine} startRequest={{ activityId: 'synthetic', players: [] }} />);
  await screen.findByText('First line.');
  const owl = avatar();
  expect(owl?.getAttribute('src')).toBe('/owl.png');

  await nextSentence();
  expect(await screen.findByText('Second line.')).toBeDefined();
  expect(avatar()).toBe(owl);

  await nextSentence();
  expect(await screen.findByText('Third line.')).toBeDefined();
  const fox = avatar();
  expect(fox?.getAttribute('src')).toBe('/fox.png');
  expect(fox).not.toBe(owl);
  expect(owl?.isConnected).toBe(false);
});
