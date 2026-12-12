import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';
// Yolandi's screen-size rule 3 (2 December): task and choice controls stay below or beside the stage, never over the picture.
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('keeps an immersive choice scene\'s prompt outside the stage', async () => {
  const step: Step = { sessionId: 's', version: '1', ageGroupId: '6-9', players: [], node: { type: 'scene', id: 'meet', title: 'Where we meet', media: { imageUrl: '/garden.jpg', alt: 'The garden' }, characters: [], speakers: [], lines: [], overlays: [], task: { text: 'Where do we meet?' }, interaction: { type: 'choices', options: [{ id: 'gate', label: 'The gate' }, { id: 'shed', label: 'The shed' }] } } };
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond: vi.fn() };
  const { container } = render(<Player engine={engine} startRequest={{ activityId: 'story', players: [] }} immersive />);
  const prompt = await screen.findByText('Where do we meet?');
  const stage = container.querySelector('img[alt="The garden"]')!.parentElement!;
  expect(stage.contains(prompt)).toBe(false);
  expect(stage.contains(screen.getByRole('group', { name: 'Choices' }))).toBe(false);
});
