import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Player } from './Player';
import { CountView } from './CountView';
import type { Engine, Step } from '../engine/types';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const base: Step = {
  sessionId: 'synthetic', version: '1', ageGroupId: '6-9', players: [], canGoBack: false,
  node: { type: 'scene', id: 'lesson', title: 'Practice', media: { imageUrl: '/picture.webp', alt: 'Three stars' }, characters: [], speakers: [], lines: [], overlays: [], task: { text: 'Look at the picture' }, interaction: { type: 'continue' } },
};

function mount(step: Step) {
  const respond = vi.fn().mockResolvedValue({ ...step, version: '2', node: { ...step.node, type: 'terminal', interaction: { type: 'terminal' } } });
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond };
  render(<Player engine={engine} startRequest={{ activityId: 'synthetic', players: [] }} muted />);
  return respond;
}

describe('seven interaction player controls', () => {
  it('places count taps in the painted picture area and shares selection with the list', async () => {
    const stage = document.createElement('div');
    document.body.append(stage);
    const onDone = vi.fn();
    const targets = [{ id: 'star', label: 'Star', region: { shape: 'rect' as const, x: .2, y: .2, w: .2, h: .2 } }, { id: 'moon', label: 'Moon', region: { shape: 'rect' as const, x: .6, y: .2, w: .2, h: .2 } }];
    render(<CountView stage={{ current: stage }} targets={targets} pictureArea={{ left: '10%', width: '80%' }} placements={[{ id: 'star', left: .2, top: .2, width: .2, height: .2 }, { id: 'moon', left: .6, top: .2, width: .2, height: .2 }]} disabled={false} onEdit={() => {}} onDone={onDone} />);
    const pictureStar = await screen.findByRole('button', { name: 'On picture: Star' });
    expect(pictureStar.parentElement?.style.left).toBe('10%');
    fireEvent.click(pictureStar);
    expect(screen.getByRole('button', { name: 'Star' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledWith(['star']);
    stage.remove();
  });
  it('holds a check pattern until explicit confirmation', async () => {
    const { task: _task, ...checkBase } = base.node;
    const step: Step = { ...base, node: { ...checkBase, type: 'check', question: { text: 'Repeat it' }, attempt: 1, scored: true, interaction: { type: 'pattern', steps: ['a', 'b', 'c'].map((id) => ({ id, label: id.toUpperCase() })), demo: ['a', 'b', 'a'] } } };
    const respond = mount(step);
    await screen.findByRole('region', { name: 'Repeat the pattern' });
    fireEvent.click(screen.getByRole('button', { name: 'A' }));
    fireEvent.click(screen.getByRole('button', { name: 'B' }));
    fireEvent.click(screen.getByRole('button', { name: 'A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(respond).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: "That's my answer" }));
    await waitFor(() => expect(respond).toHaveBeenCalledWith('synthetic', expect.objectContaining({ answer: { kind: 'pattern', stepIds: ['a', 'b', 'a'] } }), expect.anything()));
  });

  it('keeps keypad digits inside the story and sends only the answer on Done', async () => {
    const step: Step = { ...base, node: { ...base.node, interaction: { type: 'keypad', maxLength: 3, reference: 'Door code' } } };
    const respond = mount(step);
    await screen.findByRole('region', { name: 'Story keypad' });
    for (const digit of ['1', '2', '3']) fireEvent.click(screen.getByRole('button', { name: digit }));
    expect(respond).not.toHaveBeenCalled();
    expect(screen.getByText('No real call is made from this story keypad.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(respond).toHaveBeenCalledWith('synthetic', expect.objectContaining({ answer: { kind: 'keypad', value: '123' } }), expect.anything()));
  });

  it('allows a count practice retry and submits the corrected target set', async () => {
    const targets = ['one', 'two'].map((id, index) => ({ id, label: id, region: { shape: 'rect' as const, x: index * .4, y: 0, w: .2, h: .2 } }));
    const step: Step = { ...base, node: { ...base.node, interaction: { type: 'count', targets, local: { found: ['one'] } } } };
    const respond = mount(step);
    await screen.findByRole('region', { name: 'Count picture items' });
    fireEvent.click(screen.getByRole('button', { name: 'two' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(respond).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'two' }));
    fireEvent.click(screen.getByRole('button', { name: 'one' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(respond).toHaveBeenCalledWith('synthetic', expect.objectContaining({ answer: { kind: 'count', targetIds: ['one'] } }), expect.anything()));
  });
});
