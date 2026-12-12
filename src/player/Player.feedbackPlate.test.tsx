import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const base: Step = {
  sessionId: 's1', version: '1', ageGroupId: '6-9', players: [], canGoBack: false,
  node: { type: 'scene', id: 'room', title: 'The room', media: { imageUrl: '/room.webp', alt: 'A room' }, characters: [], speakers: [], lines: [], overlays: [], interaction: { type: 'continue' } },
};
const next: Step = { ...base, version: '2', node: { ...base.node, id: 'hall', title: 'The hall' } };
const hotspots = (local: NonNullable<Extract<Step['node']['interaction'], { type: 'hotspots' }>['local']>): Step => ({ ...base, node: { ...base.node, interaction: { type: 'hotspots', spots: [
  { id: 'crow', label: 'The crow', region: { shape: 'rect', x: .7, y: .1, w: .15, h: .2 } },
  { id: 'dog', label: 'The dog', region: { shape: 'rect', x: .1, y: .6, w: .2, h: .25 } },
], local } } });

async function mount(step: Step) {
  const respond = vi.fn().mockResolvedValue(next);
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond };
  const view = render(<Player engine={engine} startRequest={{ activityId: 'story', players: [] }} />);
  await screen.findByRole('heading', { name: 'The room' });
  return { respond, view };
}
const region = () => document.querySelector<HTMLElement>('[data-answer-feedback]');
// The picture's stage box: answer feedback must never be inside it (Yolandi, 2 December, screen-size rule 3).
const stageOf = () => screen.queryByRole('img', { name: 'A room' })?.parentElement;
const tap = async (name: string) => {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
  fireEvent.click(button);
};

describe('wrong-answer feedback region', () => {
  it('is one empty status region before any answer, and receives the wrong-answer text', async () => {
    await mount(hotspots({ correctId: 'crow' }));
    expect(region()?.getAttribute('role')).toBe('status');
    expect(region()?.textContent).toBe('');
    await tap('The dog');
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(region()?.textContent).toBe('Not yet. Try again.');
  });

  it('keeps the same region and changes its text when the same message repeats, so it is announced again', async () => {
    await mount(hotspots({ correctId: 'crow' }));
    const live = region();
    await tap('The dog');
    const firstText = live?.textContent;
    await tap('The dog');
    expect(region()).toBe(live);
    expect(live?.textContent).not.toBe(firstText);
    expect(live?.textContent?.replace(/\u200B/g, '')).toBe('Not yet. Try again.');
  });

  it('empties the region on the correct answer and leaves no feedback behind for the next scene', async () => {
    const { respond } = await mount(hotspots({ correctId: 'crow' }));
    await tap('The dog');
    await tap('The crow');
    await waitFor(() => expect(respond).toHaveBeenCalled());
    await screen.findByRole('heading', { name: 'The hall' });
    expect(screen.queryByText(/Not yet/)).toBeNull();
    expect(region()).toBeNull();
  });

  it('puts the feedback for a choice answered from the list in the same single region', async () => {
    await mount({ ...base, node: { ...base.node, interaction: { type: 'choices', options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], local: { correctId: 'yes' } } } });
    await tap('No');
    expect(stageOf()?.contains(region())).toBe(false);
    expect(region()?.textContent).toBe('Not yet. Try again.');
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('leaves "Nothing here" where it was, outside the answer region', async () => {
    await mount(hotspots({ correctId: 'crow' }));
    fireEvent.click(screen.getByRole('img', { name: 'A room' }));
    const nothing = await screen.findByText('Nothing here');
    expect(nothing.closest('[data-answer-feedback]')).toBeNull();
    expect(region()?.textContent).toBe('');
  });

  it('replaces an earlier "Nothing here" with the feedback for a later wrong answer, and the other way round', async () => {
    await mount(hotspots({ correctId: 'crow' }));
    fireEvent.click(screen.getByRole('img', { name: 'A room' }));
    expect(await screen.findByText('Nothing here')).toBeTruthy();
    await tap('The dog');
    expect(screen.queryByText('Nothing here')).toBeNull();
    expect(region()?.textContent).toBe('Not yet. Try again.');
    fireEvent.click(screen.getByRole('img', { name: 'A room' }));
    expect(await screen.findByText('Nothing here')).toBeTruthy();
    expect(region()?.textContent).toBe('');
  });

  it('shows a picture tap\'s wrong answer under the picture, never on it', async () => {
    await mount(hotspots({ correctId: 'crow' }));
    await tap('The dog');
    expect(region()?.textContent).toBe('Not yet. Try again.');
    expect(stageOf()?.contains(region())).toBe(false);
  });

  it('shows the right answer\'s reveal in the same region under the picture, and keeps the picture', async () => {
    const step = hotspots({ correctId: 'crow' });
    if (step.node.interaction.type === 'hotspots') step.node.interaction.spots[0]!.reveal = { text: 'The crow is on the hot lamp!' };
    await mount(step);
    const live = region();
    await tap('The dog');
    await tap('The crow');
    expect(await screen.findByText('The crow is on the hot lamp!')).toBeTruthy();
    expect(region()).toBe(live);
    expect(region()?.textContent).toBe('The crow is on the hot lamp!');
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'A room' })).toBeTruthy();
    expect(stageOf()?.contains(region())).toBe(false);
  });
  it('adds no answer region to a sequence scene, whose feedback stays beside its widget', async () => {
    await mount({ ...base, node: { ...base.node, interaction: { type: 'sequence', items: [{ id: 'a', label: 'First' }, { id: 'b', label: 'Second' }, { id: 'c', label: 'Third' }], local: { order: ['a', 'b', 'c'] } } } });
    expect(region()).toBeNull();
  });
});
