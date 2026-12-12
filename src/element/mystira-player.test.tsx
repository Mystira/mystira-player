import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, waitFor } from '@testing-library/react';
import { defineMystiraPlayer, type MystiraPlayerElement } from './mystira-player';
import type { Engine, Step } from '../engine/types';
import { PLAYER_CAPABILITIES } from '../schema/step';

defineMystiraPlayer();
afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

const first: Step = {
  sessionId: 'session-1', version: '1', ageGroupId: '6-9', players: [],
  node: { type: 'scene', id: 'door', title: 'The door', media: {}, characters: [], speakers: [], lines: [], overlays: [], interaction: { type: 'continue' }, music: { profile: 'quiet' }, exitAllowed: false },
};
const end: Step = { ...first, version: '2', node: { ...first.node, type: 'result', id: 'result', title: 'Done', correctFirstTry: 0, total: 0 } };

function makeEngine(): Engine {
  return { startSession: vi.fn().mockResolvedValue(first), resumeSession: vi.fn().mockResolvedValue(first), respond: vi.fn().mockResolvedValue(end) };
}

describe('mystira-player host element', () => {
  it('renders host-supplied comparison only for an exact active line and preserves ordinary progression', async () => {
    const voiced: Step = { ...first, node: { ...first.node, lines: [{ speakerId: 'ghost', text: 'Fire, fire!', audioUrl: '/clips/en.mp3' }] } };
    const engine: Engine = { startSession: vi.fn().mockResolvedValue(voiced), resumeSession: vi.fn(), respond: vi.fn().mockResolvedValue(end) };
    const element = document.createElement('mystira-player') as MystiraPlayerElement;
    element.setAttribute('second-language', 'af');
    element.engine = engine;
    element.muted = true;
    element.presentation = { version: 1, pairs: [{ sceneId: 'door', lineIndex: 0,
      en: { text: 'Fire, fire!', clipUrl: '/clips/en.mp3' }, af: { text: 'Vuur, vuur!', clipUrl: '/clips/af.mp3' } }] };
    document.body.append(element);
    element.start({ activityId: 'lesson', players: [] });
    const shadow = element.shadowRoot!;
    const compare = () => Array.from(shadow.querySelectorAll('button')).find((button) => button.textContent === 'Compare English and Afrikaans');
    await waitFor(() => expect(compare()).toBeDefined());
    await act(async () => { element.presentation = { version: 2, pairs: [] }; });
    expect(compare()).toBeUndefined();
    expect(engine.startSession).toHaveBeenCalledTimes(1);
    fireEvent.click(Array.from(shadow.querySelectorAll('button')).find((button) => button.textContent === 'Next')!);
    await waitFor(() => expect(shadow.querySelector('h1')?.textContent).toBe('Done'));
    expect(engine.respond).toHaveBeenCalledTimes(1);
  });
  it('notifies the host when a generic story ending is resumed', async () => {
    const terminal: Step = { ...first, node: { ...first.node, type: 'terminal', id: 'story-end', interaction: { type: 'terminal' } } };
    const engine: Engine = { startSession: vi.fn(), resumeSession: vi.fn().mockResolvedValue(terminal), respond: vi.fn() };
    const element = document.createElement('mystira-player') as MystiraPlayerElement;
    element.engine = engine;
    element.muted = true;
    const complete = vi.fn();
    element.addEventListener('mp-complete', complete);
    document.body.append(element);
    element.resume('session-1');
    await waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
    expect((complete.mock.calls[0]![0] as CustomEvent).detail).toEqual({ sessionId: 'session-1' });
    expect(element.shadowRoot?.querySelector('button')).toBeNull();
  });
  it('renders in a shadow root and emits only sanitized composed lifecycle events', async () => {
    const engine = makeEngine();
    const element = document.createElement('mystira-player') as MystiraPlayerElement;
    const events: Record<string, unknown>[] = [];
    for (const name of ['mp-ready', 'mp-node-enter', 'mp-answer', 'mp-complete']) {
      document.addEventListener(name, (event) => events.push({ name, detail: (event as CustomEvent).detail }), { once: true });
    }
    element.engine = engine;
    element.setAttribute('theme', 'mystira-light');
    element.innerHTML = '<span slot="end-cta">Host next step</span>';
    document.body.append(element);
    element.start({ activityId: 'lesson', players: [{ type: 'Guest', displayName: 'Demo' }] });
    const shadow = element.shadowRoot!;
    expect(shadow.querySelector('style')?.textContent).toContain(':host([theme="mystira-light"])');
    await waitFor(() => expect(shadow.querySelector('h1')?.textContent).toBe('The door'));
    await act(async () => { element.setAttribute('theme', 'mystira-dark'); element.muted = true; });
    expect(engine.startSession).toHaveBeenCalledTimes(1);
    expect(events.find((event) => event.name === 'mp-node-enter')?.detail).toEqual({ sessionId: 'session-1', nodeId: 'door', nodeType: 'scene', music: 'quiet', exitAllowed: false });
    fireEvent.click(Array.from(shadow.querySelectorAll('button')).find((button) => button.textContent === 'Next')!);
    await waitFor(() => expect(shadow.querySelector('h1')?.textContent).toBe('Done'));
    expect(events.find((event) => event.name === 'mp-answer')?.detail).toEqual({ sessionId: 'session-1', nodeId: 'door', answerKind: 'continue' });
    expect(events.find((event) => event.name === 'mp-complete')?.detail).toEqual({ sessionId: 'session-1' });
    expect(element.hasAttribute('data-complete')).toBe(true);
    expect(shadow.querySelector('slot[name="end-cta"]')).not.toBeNull();
    expect(JSON.stringify(events)).not.toContain('Demo');
  });

  it('resumes through the host engine and unmounts cleanly', async () => {
    const engine = makeEngine();
    const element = document.createElement('mystira-player') as MystiraPlayerElement;
    element.engine = engine;
    element.muted = true;
    document.body.append(element);
    element.resume('session-1');
    await waitFor(() => expect(element.shadowRoot?.querySelector('h1')?.textContent).toBe('The door'));
    expect(engine.resumeSession).toHaveBeenCalledWith('session-1', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(engine.startSession).not.toHaveBeenCalled();
    element.remove();
    expect(element.shadowRoot?.querySelector('[part="player"]')?.childElementCount).toBe(0);
  });
});

describe('mystira-player capabilities (staged-scenes requirement 3.1)', () => {
  const shotStep: Step = {
    sessionId: 'session-shots', version: '1', ageGroupId: '6-9', players: [], presentation: { requires: ['stage.shots@1'] },
    node: { ...first.node, id: 'staged', title: 'Staged', media: { shots: [
      { id: 'a', imageUrl: 'https://assets.example/a.png', alt: 'Picture A' },
      { id: 'b', imageUrl: 'https://assets.example/b.png', alt: 'Picture B' },
    ] } },
  };
  const clockStep: Step = { ...shotStep, presentation: { requires: ['stage.shots@1', 'stage.clock@1'] } };
  const startWith = async (step: Step) => {
    const element = document.createElement('mystira-player') as MystiraPlayerElement;
    element.engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond: vi.fn() };
    element.muted = true;
    document.body.append(element);
    element.start({ activityId: 'lesson', players: [] });
    return element.shadowRoot!;
  };
  it('is readable on the class and on an unconnected element before start(), reports stage.shots@1 and not stage.clock@1', () => {
    const Element = customElements.get('mystira-player') as unknown as typeof MystiraPlayerElement;
    const element = document.createElement('mystira-player') as MystiraPlayerElement;
    for (const list of [Element.capabilities, element.capabilities]) {
      expect(list).toContain('stage.shots@1');
      expect(list).not.toContain('stage.clock@1');
      expect([...list]).toEqual([...PLAYER_CAPABILITIES]);
    }
    expect(element.capabilities).toBe(Element.capabilities);
  });
  it('cannot be mutated or replaced, and the Player keeps its own supported set', async () => {
    const element = document.createElement('mystira-player') as MystiraPlayerElement;
    const list = element.capabilities as string[];
    expect(Object.isFrozen(list)).toBe(true);
    expect(() => list.push('stage.clock@1')).toThrow(TypeError);
    expect(() => { list[0] = 'stage.clock@1'; }).toThrow(TypeError);
    expect(() => { (element as unknown as { capabilities: string[] }).capabilities = ['stage.clock@1']; }).toThrow(TypeError);
    expect(element.capabilities).not.toContain('stage.clock@1');
    expect(PLAYER_CAPABILITIES as readonly string[]).not.toContain('stage.clock@1');
    const clocked = await startWith(clockStep);
    await waitFor(() => expect(clocked.querySelector('[role="alert"]')?.textContent).toContain('This part cannot be shown here yet'));
    document.body.replaceChildren();
    const staged = await startWith(shotStep);
    await waitFor(() => expect([...staged.querySelectorAll('button')].some((button) => button.textContent === 'Next picture')).toBe(true));
  });
  it('rides on mp-ready, and a listener that ignores the detail still fires once', () => {
    const element = document.createElement('mystira-player') as MystiraPlayerElement;
    const details: { capabilities?: readonly string[] }[] = [];
    const plain = vi.fn();
    element.addEventListener('mp-ready', (event) => details.push((event as CustomEvent).detail));
    element.addEventListener('mp-ready', plain);
    document.body.append(element);
    expect(plain).toHaveBeenCalledTimes(1);
    expect(details).toHaveLength(1);
    expect(details[0]!.capabilities).toBe(element.capabilities);
    expect(details[0]!.capabilities).toContain('stage.shots@1');
  });
});
