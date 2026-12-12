import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';
import fixture from '../schema/fixtures/feedback-steps.v1.proposed.json';
import { BlazorInteropEngine } from '../engine/legacy/BlazorInteropEngine';

// Host-backed presentation (staged scenes spec, requirement 13) driven by the agreed Player fixture
// `feedback-steps.v1.proposed.json` (#71 head 25687c8). Synthetic wording and media; no Fire Door content.

class FakeAudio {
  static all: FakeAudio[] = [];
  currentTime = 0;
  duration = Number.NaN;
  paused = true;
  ended = false;
  onplay: (() => void) | null = null;
  onpause: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeupdate: (() => void) | null = null;
  pause = vi.fn(() => { this.paused = true; });
  play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  removeAttribute = vi.fn();
  load = vi.fn();
  constructor(public src: string) { FakeAudio.all.push(this); }
}
class FakeUtterance {
  static all: FakeUtterance[] = [];
  lang = '';
  pitch = 1;
  rate = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) { FakeUtterance.all.push(this); }
}
const speak = vi.fn();
const cancel = vi.fn();

type FixtureStep = { case: string; step: Step };
const fixtureStep = (prefix: string): Step => structuredClone((fixture.steps as unknown as FixtureStep[]).find((item) => item.case.startsWith(prefix))!.step);
const request = { activityId: 'synthetic', players: [] };
const spoken = () => speak.mock.calls.map(([utterance]) => (utterance as FakeUtterance).text);
const endSpeech = () => act(() => { (speak.mock.calls.at(-1)![0] as FakeUtterance).onend?.(); });
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

function mount(first: Step, respond: Engine['respond'] = vi.fn(), props: Partial<Parameters<typeof Player>[0]> = {}) {
  const onError = vi.fn();
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(first), resumeSession: vi.fn().mockResolvedValue(first), respond };
  const view = render(<Player engine={engine} startRequest={request} initialGesture onError={onError} {...props} />);
  return { engine, onError, view };
}

beforeEach(() => {
  FakeAudio.all = [];
  FakeUtterance.all = [];
  speak.mockReset();
  cancel.mockReset();
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('speechSynthesis', { speak, cancel, getVoices: () => [] });
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('speaker-bound prompts', () => {
  it('shows who asks the task, and sends the try to the Host because the Step has no answer key', async () => {
    const respond = vi.fn().mockResolvedValue(fixtureStep('practice: wrong try'));
    mount(fixtureStep('practice: first'), respond);
    expect((await screen.findByText('Find the hazard. Tap it.')).parentElement?.textContent).toBe('Ghost: Find the hazard. Tap it.');
    fireEvent.click(screen.getByRole('button', { name: 'The jar' }));
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond.mock.calls[0]![1]).toMatchObject({ nodeId: 'hazard', version: 'hazard:1', answer: { kind: 'choice', choiceId: 'jar' } });
    expect(respond.mock.calls[0]![1]).not.toHaveProperty('wrongTries');
  });

  it('shows who asks the check question', async () => {
    mount(fixtureStep('check: attempt 1'));
    expect((await screen.findByText('Which object should move away from the heat?')).parentElement?.textContent).toBe('Ghost: Which object should move away from the heat?');
  });
});

describe('Host-selected feedback', () => {
  it('speaks wrong feedback in order, in each speaker\'s box, hides the prompt meanwhile, then brings it back', async () => {
    mount(fixtureStep('practice: wrong try'));
    await waitFor(() => expect(spoken()).toEqual(['A jar is safe.']));
    expect(screen.getByText('Ghost')).toBeDefined();
    expect(screen.queryByText('Find the hazard. Tap it.')).toBeNull();
    endSpeech();
    await waitFor(() => expect(spoken()).toEqual(['A jar is safe.', 'Look near the heat.']));
    expect(screen.getByText('Caller')).toBeDefined();
    expect(screen.queryByText('Find the hazard. Tap it.')).toBeNull();
    endSpeech();
    await waitFor(() => expect(screen.getByText('Find the hazard. Tap it.')).toBeDefined());
    // The question stays answerable, and the Player chose no line of its own.
    expect(screen.getByRole('button', { name: 'The jar' })).toBeDefined();
    expect(screen.queryByText('Not yet. Try again.')).toBeNull();
    expect(spoken()).toHaveLength(2);
  });

  it('starts Host feedback with its own first line, never with the task clip, even when the task has one', async () => {
    const step = fixtureStep('practice: wrong try');
    (step.node as { task?: { text: string; audioUrl?: string } }).task!.audioUrl = 'https://media.example/clips/task.mp3';
    mount(step);
    await waitFor(() => expect(spoken()).toEqual(['A jar is safe.']));
    expect(FakeAudio.all.map((clip) => clip.src)).not.toContain('https://media.example/clips/task.mp3');
    endSpeech();
    await waitFor(() => expect(spoken()).toHaveLength(2));
    endSpeech();
    fireEvent.click(screen.getByRole('button', { name: 'Replay line' }));
    await waitFor(() => expect(spoken().at(-1)).toBe('A jar is safe.'));
    expect(FakeAudio.all.map((clip) => clip.src)).not.toContain('https://media.example/clips/task.mp3');
  });
  it('replays the whole feedback sequence from its first line, and Replay never answers', async () => {
    const respond = vi.fn();
    mount(fixtureStep('practice: wrong try'), respond);
    await waitFor(() => expect(spoken()).toEqual(['A jar is safe.']));
    endSpeech();
    await waitFor(() => expect(spoken()).toHaveLength(2));
    endSpeech();
    fireEvent.click(screen.getByRole('button', { name: 'Replay line' }));
    await waitFor(() => expect(spoken()).toEqual(['A jar is safe.', 'Look near the heat.', 'A jar is safe.']));
    endSpeech();
    await waitFor(() => expect(spoken().at(-1)).toBe('Look near the heat.'));
    expect(respond).not.toHaveBeenCalled();
  });

  it('plays a correct reveal\'s clip, then offers only Next', async () => {
    const respond = vi.fn().mockResolvedValue(fixtureStep('result:'));
    mount(fixtureStep('practice: right try'), respond);
    await waitFor(() => expect(FakeAudio.all.map((clip) => clip.src)).toEqual(['https://media.example/clips/ghost-paper.mp3']));
    expect(screen.getAllByText('Paper near heat can catch fire.').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'The papers' })).toBeNull();
    expect(screen.queryByText('Find the hazard. Tap it.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(respond.mock.calls[0]![1]).toMatchObject({ answer: { kind: 'continue' }, version: 'hazard:3' }));
  });

  it('on resume shows the same feedback again and speaks it only after a gesture', async () => {
    const step = fixtureStep('practice: wrong try');
    const engine: Engine = { startSession: vi.fn(), resumeSession: vi.fn().mockResolvedValue(step), respond: vi.fn() };
    render(<Player engine={engine} resumeSessionId="synthetic-session" />);
    expect(await screen.findByText('A jar is safe.', { selector: 'span, p, *' })).toBeDefined();
    await settle();
    expect(speak).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByRole('region', { name: 'Story player' }));
    await waitFor(() => expect(spoken()).toEqual(['A jar is safe.']));
    expect(engine.resumeSession).toHaveBeenCalledWith('synthetic-session', expect.anything());
  });
});

describe('assessment and result', () => {
  it('teaches after a second wrong try and moves on only when the child presses Next', async () => {
    const respond = vi.fn().mockResolvedValue(fixtureStep('result:'));
    mount(fixtureStep('check: second wrong'), respond);
    await waitFor(() => expect(spoken()).toEqual(['Move paper away from heat because it can catch fire.']));
    endSpeech();
    await settle();
    expect(respond).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(respond.mock.calls[0]![1]).toMatchObject({ nodeId: 'check-1-teach', answer: { kind: 'continue' } }));
  });

  it('shows and speaks only the result line the Host selected, with the child\'s own count', async () => {
    mount(fixtureStep('result:'));
    await waitFor(() => expect(spoken()).toEqual(['You found some answers.']));
    expect(screen.getByText('2 of 3 correct on the first try')).toBeDefined();
  });
});

describe('explicit silence', () => {
  it('lines: [] shows no dialogue and narrates nothing', async () => {
    mount(fixtureStep('scene with an authored start cue'));
    await screen.findByRole('heading', { name: 'The alarm' });
    await settle();
    expect(speak).not.toHaveBeenCalled();
    expect(FakeAudio.all).toHaveLength(0);
    expect(screen.queryByText('Narrator')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Replay line' })).toBeNull();
  });
});

describe('unsupported capabilities', () => {
  it('shows the unsupported state for an unknown required capability, tells the Host and submits nothing', async () => {
    const step = fixtureStep('practice: first');
    step.presentation = { requires: ['speakers.bound@1', 'stage.clock@1'] };
    const respond = vi.fn();
    const { onError } = mount(step, respond);
    expect((await screen.findByRole('alert')).textContent).toContain('This part cannot be shown here yet');
    expect(onError).toHaveBeenCalledWith('unsupported', false);
    expect(screen.queryByRole('button', { name: 'The jar' })).toBeNull();
    expect(respond).not.toHaveBeenCalled();
    expect(speak).not.toHaveBeenCalled();
  });

  it('rejects feedback the Step did not declare instead of showing the question without it', async () => {
    const step = fixtureStep('practice: wrong try');
    step.presentation = { requires: ['speakers.bound@1'] };
    const { onError } = mount(step);
    await screen.findByRole('alert');
    expect(onError).toHaveBeenCalledWith('unsupported', false);
    expect(screen.queryByText('A jar is safe.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'The jar' })).toBeNull();
  });

  it('through the Blazor adapter: renders declared feedback, and shows the unsupported state for an unknown capability', async () => {
    const ok = new BlazorInteropEngine({ invokeMethodAsync: vi.fn().mockResolvedValue({ step: fixtureStep('practice: wrong try') }) });
    const first = render(<Player engine={ok} resumeSessionId="synthetic-session" initialGesture />);
    await waitFor(() => expect(spoken()).toEqual(['A jar is safe.']));
    first.unmount();
    const unknown = fixtureStep('result:');
    unknown.presentation = { requires: ['stage.clock@1'] };
    const onError = vi.fn();
    const bad = new BlazorInteropEngine({ invokeMethodAsync: vi.fn().mockResolvedValue({ step: unknown }) });
    render(<Player engine={bad} resumeSessionId="synthetic-session" initialGesture onError={onError} />);
    expect((await screen.findByRole('alert')).textContent).toContain('This part cannot be shown here yet');
    expect(onError).toHaveBeenCalledWith('unsupported', false);
    expect(screen.queryByText('You found some answers.')).toBeNull();
  });
  it('through the Blazor adapter: a conflict whose current Step is unsupported replaces the stale scene with the unsupported state', async () => {
    const current = fixtureStep('practice: wrong try');
    current.presentation = { requires: ['stage.clock@1'] };
    const invokeMethodAsync = vi.fn()
      .mockResolvedValueOnce({ step: fixtureStep('practice: first') })
      .mockResolvedValueOnce({ error: { kind: 'conflict', message: 'Scene moved', currentStep: current } });
    const onError = vi.fn();
    render(<Player engine={new BlazorInteropEngine({ invokeMethodAsync })} startRequest={request} initialGesture onError={onError} />);
    fireEvent.click(await screen.findByRole('button', { name: 'The jar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('This part cannot be shown here yet');
    expect(onError).toHaveBeenCalledWith('unsupported', false);
    expect(screen.queryByRole('button', { name: 'The jar' })).toBeNull();
    expect(invokeMethodAsync).toHaveBeenCalledTimes(2);
  });  it('through the Blazor adapter: Play again that starts on an unsupported Step shows the unsupported state, not the old result', async () => {
    const unknown = fixtureStep('practice: first');
    unknown.presentation = { requires: ['stage.clock@1'] };
    const invokeMethodAsync = vi.fn().mockResolvedValueOnce({ step: fixtureStep('result:') }).mockResolvedValueOnce({ step: unknown });
    const onError = vi.fn();
    render(<Player engine={new BlazorInteropEngine({ invokeMethodAsync })} startRequest={request} initialGesture onError={onError} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Play again' }));
    expect((await screen.findByRole('alert')).textContent).toContain('This part cannot be shown here yet');
    expect(onError).toHaveBeenCalledWith('unsupported', false);
    expect(screen.queryByText('2 of 3 correct on the first try')).toBeNull();
  });  it('replaces the current scene when the Host answers with an unsupported Step', async () => {
    const next = fixtureStep('practice: wrong try');
    next.presentation = { requires: ['stage.motion@1'] };
    const respond = vi.fn().mockResolvedValue(next);
    mount(fixtureStep('practice: first'), respond);
    fireEvent.click(await screen.findByRole('button', { name: 'The jar' }));
    await screen.findByRole('alert');
    expect(screen.queryByText('Find the hazard. Tap it.')).toBeNull();
    expect(respond).toHaveBeenCalledTimes(1);
  });
});
