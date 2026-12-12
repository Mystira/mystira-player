import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Engine, Step } from '../engine/types';
import { Player } from './Player';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const cases = [
  { scene: 'q1_verify', withheld: 'frog', label: 'The jar of frog eyes', pictured: ['slime', 'papers'], correct: 'papers' },
  { scene: 'q3_where', withheld: 'room', label: 'The smoky room', pictured: ['cat', 'witch'], correct: 'room' },
] as const;

function step(scene: string, withheld: string, label: string, pictured: readonly string[], correct: string): Step {
  return {
    sessionId: 'assessment', version: '1', ageGroupId: '6-9', players: [], canGoBack: false,
    node: {
      type: 'scene', id: scene, title: scene, media: { imageUrl: `/mummys-party/layouts/${scene}.jpg`, alt: scene },
      characters: [], speakers: [], lines: [], overlays: [],
      interaction: { type: 'hotspots', spots: [
        { id: withheld, label, region: { shape: 'rect', x: .1, y: .1, w: .1, h: .1 } },
        ...pictured.map((id, index) => ({ id, label: id, region: { shape: 'rect' as const, x: .3 + index * .25, y: .4, w: .15, h: .2 } })),
      ], local: { correctId: correct } },
    },
  };
}

async function mount(scene: string, withheld: string, label: string, pictured: readonly string[], correct: string, narrow: boolean) {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: narrow, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  const respond = vi.fn().mockResolvedValue(step(scene, withheld, label, pictured, correct));
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(step(scene, withheld, label, pictured, correct)), resumeSession: vi.fn(), respond };
  const view = render(<Player engine={engine} startRequest={{ activityId: 'fire_door', players: [] }} hotspotAsChoiceIds={(id) => id === scene ? [withheld] : []} />);
  await screen.findByRole('heading', { name: scene });
  return { view, respond };
}

describe('Story-withheld assessment picture boxes', () => {
  for (const { scene, withheld, label, pictured, correct } of cases) {
    it(`${scene} keeps ${withheld} out of the desktop picture and keyboard-reachable as a semantic answer`, async () => {
      const { view, respond } = await mount(scene, withheld, label, pictured, correct, false);
      expect([...view.container.querySelectorAll('[data-tap-layer] [data-spot]')].map((item) => item.getAttribute('data-spot'))).toEqual(pictured);
      expect(view.container.querySelector(`[data-tap-layer] [data-spot="${withheld}"]`)).toBeNull();
      const choice = screen.getByRole('group', { name: 'Choose an object' }).querySelector<HTMLButtonElement>(`[data-spot="${withheld}"]`)!;
      choice.focus();
      expect(document.activeElement).toBe(choice);
      fireEvent.click(choice);
      if (withheld === correct) expect(respond).toHaveBeenCalledWith('assessment', expect.objectContaining({ answer: { kind: 'hotspot', hotspotId: withheld } }), expect.anything());
      else expect(view.container.querySelector('[data-answer-feedback]')?.textContent).toContain('Not yet');
    });

    it(`${scene} shows all accepted answers in the 390px semantic list with no picture hits`, async () => {
      const { view } = await mount(scene, withheld, label, pictured, correct, true);
      expect(view.container.querySelector('[data-tap-layer]')).toBeNull();
      const group = screen.getByRole('group', { name: 'Choose an object' });
      expect([...group.querySelectorAll('[data-spot]')].map((item) => item.getAttribute('data-spot'))).toEqual([withheld, ...pictured]);
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    });
  }
});
