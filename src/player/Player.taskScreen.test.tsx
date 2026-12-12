import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const request = { activityId: 'story', players: [] };
const base: Step = {
  sessionId: 'visit', version: '1', ageGroupId: '6-9', players: [], canGoBack: false,
  node: { type: 'scene', id: 'lights', title: 'The party lights', media: {}, characters: [], speakers: [], overlays: [],
    lines: [], task: { text: 'Find the hazard by the lights. Tap it.' },
    interaction: { type: 'hotspots', spots: [{ id: 'socket', label: 'Socket', region: { shape: 'rect', x: .1, y: .1, w: .2, h: .2 } }, { id: 'lamp', label: 'Lamp', region: { shape: 'rect', x: .5, y: .1, w: .2, h: .2 } }] } },
};
const engineFor = (step: Step): Engine => ({ startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond: vi.fn() });

describe('task screen', () => {
  it('shows a single task strip and no empty dialogue card on an authored-silent scene', async () => {
    const view = render(<Player engine={engineFor(base)} startRequest={request} />);
    expect(await screen.findByText('Find the hazard by the lights. Tap it.')).toBeTruthy();
    expect(view.container.querySelector('[class*="dialogue"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Replay line' })).toBeNull();
  });

  it('shows only exact task translations, beside the task, with a provisional label', async () => {
    render(<Player engine={engineFor(base)} startRequest={request} taskTranslation={(sceneId, text) =>
      sceneId === 'lights' && text === base.node.task?.text ? { af: 'Vind die gevaar by die liggies.', 'es-MX': 'Encuentra el peligro junto a las luces.' } : undefined} />);
    const selector = await screen.findByRole('combobox', { name: 'Second language' });
    expect([...(selector as HTMLSelectElement).options].map((option) => option.value)).toEqual(['none', 'af', 'es-MX']);
    fireEvent.change(selector, { target: { value: 'af' } });
    expect(screen.getByText('Vind die gevaar by die liggies.')).toBeTruthy();
    expect(screen.getByText('Demo translation · review pending')).toBeTruthy();
  });

  it('reveals only Story-reviewed task-specific idle copy after inactivity and resets on interaction', async () => {
    vi.useFakeTimers();
    const hinted: Step = { ...base, node: { ...base.node, interaction: { type: 'hotspots', spots: [{ id: 'socket', label: 'Socket', region: { shape: 'rect', x: .1, y: .1, w: .2, h: .2 } }, { id: 'lamp', label: 'Lamp', region: { shape: 'rect', x: .5, y: .1, w: .2, h: .2 } }], local: { correctId: 'socket', feedback: { hint: { text: 'Look near the lights.' } } } } } };
    const view = render(<Player engine={engineFor(hinted)} startRequest={request} idleHint={(sceneId, text) => sceneId === 'lights' && text === base.node.task?.text ? 'Take another look near the lights.' : undefined} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText('Take another look near the lights.')).toBeNull();
    act(() => { vi.advanceTimersByTime(12_000); });
    expect(screen.getByText('Take another look near the lights.')).toBeTruthy();
    expect(screen.queryByText('Look near the lights.')).toBeNull();
    fireEvent.pointerDown(view.container.querySelector('section')!);
    expect(screen.queryByText('Take another look near the lights.')).toBeNull();
    act(() => { vi.advanceTimersByTime(12_000); });
    expect(screen.getByText('Take another look near the lights.')).toBeTruthy();
  });
});
