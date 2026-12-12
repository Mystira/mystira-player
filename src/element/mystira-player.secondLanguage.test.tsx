import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { defineMystiraPlayer, type MystiraPlayerElement } from './mystira-player';
import type { Engine, Step } from '../engine/types';

defineMystiraPlayer();
afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); sessionStorage.clear(); });
const voiced: Step = { sessionId: 's1', version: '1', ageGroupId: '6-9', players: [],
  node: { type: 'scene', id: 'door', title: 'The door', media: {}, characters: [], speakers: [], overlays: [],
    lines: [{ speakerId: 'ghost', text: 'Fire!', audioUrl: '/clips/en.mp3' }], interaction: { type: 'continue' } } };
const presentation = { version: 1, pairs: [{ sceneId: 'door', lineIndex: 0,
  en: { text: 'Fire!', clipUrl: '/clips/en.mp3' }, af: { text: 'Vuur!', clipUrl: '/clips/af.mp3' }, de: { text: 'Feuer!' } }] };

function mount(secondLanguage: string | null) {
  const element = document.createElement('mystira-player') as MystiraPlayerElement;
  if (secondLanguage !== null) element.setAttribute('second-language', secondLanguage);
  element.engine = { startSession: vi.fn().mockResolvedValue(voiced), resumeSession: vi.fn(), respond: vi.fn() } as Engine;
  element.muted = true;
  element.presentation = presentation;
  document.body.append(element);
  element.start({ activityId: 'lesson', players: [] });
  const buttons = () => Array.from(element.shadowRoot!.querySelectorAll('button')).map((button) => button.textContent);
  return { element, buttons };
}

describe('second-language attribute', () => {
  it('compares with German when second-language="de"', async () => {
    const { buttons } = mount('de');
    await waitFor(() => expect(buttons()).toContain('Compare English and German'));
  });
  it('restores the session choice when the attribute is absent, and an unknown value means none', async () => {
    sessionStorage.setItem('mp:second-language', 'de');
    const restored = mount(null);
    await waitFor(() => expect(restored.buttons()).toContain('Compare English and German'));
    restored.element.remove();
    const unknown = mount('fr');
    await waitFor(() => expect(unknown.buttons()).toContain('Next'));
    expect(unknown.buttons().some((text) => text?.startsWith('Compare'))).toBe(false);
  });
  it('treats a missing or unknown value as no second language when nothing was chosen', async () => {
    for (const value of [null, 'fr']) {
      const { element, buttons } = mount(value);
      await waitFor(() => expect(buttons()).toContain('Next'));
      expect(buttons().some((text) => text?.startsWith('Compare'))).toBe(false);
      element.remove();
    }
  });
});
