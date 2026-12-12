import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';
import { shotsStep } from '../schema/fixtures/staged-shots.fixture';
import { pictureBox } from './pictureBox';

// The real capability list is used: the Player reports stage.shots@1, so no test widens it.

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

type Node = Step['node'];
const clone = (): Step => structuredClone(shotsStep);
const withNode = (over: Partial<Record<keyof Node, unknown>>, step = clone()): Step => ({ ...step, node: { ...step.node, ...over } as Node });
const continueStep = (over: Partial<Record<keyof Node, unknown>> = {}) => withNode({ interaction: { type: 'continue' }, task: undefined, ...over });
const other: Step = { ...clone(), presentation: undefined, version: '9', node: { type: 'scene', id: 'scene-hall', title: 'The hall', media: {}, characters: [], speakers: [], lines: [], overlays: [], interaction: { type: 'continue' } } };
const request = { activityId: 'story', players: [] };

async function mount(step: Step, respond = vi.fn().mockResolvedValue(other), props: Partial<Parameters<typeof Player>[0]> = {}) {
  const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn().mockResolvedValue(step), respond };
  const view = render(<Player engine={engine} startRequest={request} {...props} />);
  await screen.findByRole('heading', { name: step.node.title });
  return { engine, respond, view };
}
const picture = () => document.querySelector<HTMLImageElement>('img[class*="media"]');
const nextPicture = () => screen.queryByRole('button', { name: 'Next picture' });
const nextSentence = () => fireEvent.click(screen.getByRole('button', { name: 'Next sentence' }));
const tapLayer = () => document.querySelector('[data-tap-layer]');
const list = () => screen.queryByRole('group', { name: 'Choose an object' });
const announcer = () => document.querySelector('[data-shot-announcer]');
const toLast = () => { fireEvent.click(nextPicture()!); fireEvent.click(nextPicture()!); };
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  FakeAudio.all = [];
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('speechSynthesis', { speak: vi.fn(), cancel: vi.fn() });
  vi.stubGlobal('SpeechSynthesisUtterance', class { onend = null; onerror = null; constructor(public text: string) {} });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('shots: what is shown', () => {
  it('starts on the first shot with its own picture, layer and alt, and offers Next picture', async () => {
    await mount(clone());
    expect(picture()?.getAttribute('src')).toBe('https://assets.example/shots/gate.png');
    expect(picture()?.alt).toBe('The gate of the old garden');
    expect(screen.getByRole('img', { name: 'Low mist' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'A glowing lantern' })).toBeNull();
    expect(nextPicture()).toBeTruthy();
  });
  it('falls back to the node layer, never the previous shot\'s, on a shot that omits layers', async () => {
    await mount(clone());
    fireEvent.click(nextPicture()!);
    expect(picture()?.getAttribute('src')).toBe('https://assets.example/shots/path.png');
    expect(screen.getByRole('img', { name: 'A glowing lantern' })).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Low mist' })).toBeNull();
  });
  it('makes a new picture element at each cut and adds no animation class', async () => {
    await mount(clone());
    const first = picture()!;
    const className = first.className;
    fireEvent.click(nextPicture()!);
    expect(picture()).not.toBe(first);
    expect(picture()!.className).toBe(className);
  });
});

describe('shots: line-bound cuts and Next picture', () => {
  it('cuts when the shown line reaches the next shot\'s fromLine, and not before', async () => {
    await mount(clone());
    nextSentence();
    expect(picture()?.getAttribute('src')).toContain('gate.png');
    nextSentence();
    expect(picture()?.getAttribute('src')).toContain('path.png');
  });
  it('Next sentence moves only the line and Next picture moves only the shot', async () => {
    await mount(clone());
    fireEvent.click(nextPicture()!);
    expect(picture()?.getAttribute('src')).toContain('path.png');
    expect(screen.getByText('We reached the garden gate.')).toBeTruthy();
    nextSentence();
    expect(picture()?.getAttribute('src')).toContain('path.png');
  });
  it('reaches a shot without fromLine only through Next picture', async () => {
    await mount(clone());
    nextSentence(); nextSentence(); nextSentence();
    expect(picture()?.getAttribute('src')).toContain('path.png');
    fireEvent.click(nextPicture()!);
    expect(picture()?.getAttribute('src')).toContain('patch.png');
    expect(nextPicture()).toBeNull();
  });
  it('shows an unbound middle shot before a line-bound one when Next picture is pressed on its line', async () => {
    const step = clone();
    const [gate, path, patch] = step.node.media.shots!;
    step.node.media.shots = [gate!, patch!, path!];
    await mount(step);
    nextSentence(); nextSentence();
    expect(picture()?.getAttribute('src')).toContain('gate.png');
    fireEvent.click(nextPicture()!);
    expect(picture()?.getAttribute('src')).toContain('patch.png');
    nextSentence();
    expect(picture()?.getAttribute('src')).toContain('path.png');
  });
  it('never cuts on a timer', async () => {
    await mount(clone());
    vi.useFakeTimers();
    act(() => { vi.advanceTimersByTime(10 * 60_000); });
    vi.useRealTimers();
    expect(picture()?.getAttribute('src')).toContain('gate.png');
  });
  it('cuts when a recorded clip ends and the next line reaches fromLine', async () => {
    const step = clone();
    step.node.lines = step.node.lines.map((line, index) => ({ ...line, audioUrl: `https://assets.example/line-${index}.mp3` }));
    await mount(step, undefined, { initialGesture: true });
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    act(() => { FakeAudio.all[0]!.onended?.(); });
    await waitFor(() => expect(FakeAudio.all).toHaveLength(2));
    expect(picture()?.getAttribute('src')).toContain('gate.png');
    act(() => { FakeAudio.all[1]!.onended?.(); });
    await waitFor(() => expect(picture()?.getAttribute('src')).toContain('path.png'));
  });
  it('announces a cut with the picture number and alt, and not the first picture', async () => {
    await mount(clone());
    expect(announcer()?.textContent).toBe('');
    fireEvent.click(nextPicture()!);
    await waitFor(() => expect(announcer()?.textContent).toBe('Picture 2 of 3: A path between the pumpkins'));
  });
  it('announces in Afrikaans and names the button Volgende prent', async () => {
    await mount(clone(), undefined, { locale: 'af' });
    fireEvent.click(screen.getByRole('button', { name: 'Volgende prent' }));
    await waitFor(() => expect(announcer()?.textContent).toBe('Prent 2 van 3: A path between the pumpkins'));
  });
  it('has no shot announcer on a node without shots', async () => {
    await mount(other);
    expect(announcer()).toBeNull();
  });
});

describe('shots: answers only on the last shot', () => {
  it('offers no tap layer, choice list or stage feedback before the last shot', async () => {
    const { respond } = await mount(clone());
    expect(tapLayer()).toBeNull();
    expect(list()).toBeNull();
    fireEvent.click(picture()!);
    expect(screen.queryByText('Nothing here')).toBeNull();
    fireEvent.click(nextPicture()!);
    expect(tapLayer()).toBeNull();
    expect(list()).toBeNull();
    expect(respond).not.toHaveBeenCalled();
  });
  it('hides choices and Next until the last shot, then answers through them', async () => {
    const choices = withNode({ interaction: { type: 'choices', options: [{ id: 'a', label: 'The left sign' }, { id: 'b', label: 'The right sign' }] } });
    const { respond } = await mount(choices);
    expect(screen.queryByRole('group', { name: 'Choices' })).toBeNull();
    toLast();
    fireEvent.click(screen.getByRole('button', { name: 'The left sign' }));
    await waitFor(() => expect(respond).toHaveBeenCalledWith('session-shots', expect.objectContaining({ answer: { kind: 'choice', choiceId: 'a' } }), expect.anything()));
  });
  it('hides the continue Next until the last shot', async () => {
    const { respond } = await mount(continueStep());
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    toLast();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
  });
  it('consumes auto-advance on an early shot and waits for the child', async () => {
    const step = continueStep({ autoAdvance: true, lines: [{ speakerId: 'mira', text: 'One.', audioUrl: 'https://assets.example/one.mp3' }, { speakerId: 'mira', text: 'Two.', audioUrl: 'https://assets.example/two.mp3' }], media: { ...clone().node.media, shots: [clone().node.media.shots![0], { ...clone().node.media.shots![1], fromLine: undefined }] } });
    const { respond } = await mount(step, undefined, { initialGesture: true });
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    act(() => { FakeAudio.all[0]!.onended?.(); });
    await waitFor(() => expect(FakeAudio.all).toHaveLength(2));
    act(() => { FakeAudio.all[1]!.onended?.(); });
    await settle();
    expect(respond).not.toHaveBeenCalled();
    fireEvent.click(nextPicture()!);
    await settle();
    expect(respond).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
  });
  it('allows Back on any shot', async () => {
    const { respond } = await mount({ ...continueStep(), canGoBack: true });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(respond).toHaveBeenCalledWith('session-shots', expect.objectContaining({ answer: { kind: 'back' } }), expect.anything()));
  });
  it('shows shots on a terminal node and gates nothing there', async () => {
    await mount(withNode({ type: 'terminal', interaction: { type: 'terminal' }, task: undefined }));
    expect(picture()?.getAttribute('src')).toContain('gate.png');
    toLast();
    expect(picture()?.getAttribute('src')).toContain('patch.png');
  });
});

describe('shots: arriving on a node', () => {
  it('starts on the first shot after Back returns to the node', async () => {
    const back = { ...continueStep(), version: '3' };
    const respond = vi.fn().mockResolvedValueOnce({ ...other, canGoBack: true }).mockResolvedValueOnce(back);
    await mount(continueStep(), respond);
    toLast();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { name: 'The hall' });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'The pumpkin patch' });
    expect(picture()?.getAttribute('src')).toContain('gate.png');
  });
  it('starts on the first shot on Resume', async () => {
    const step = clone();
    const engine: Engine = { startSession: vi.fn(), resumeSession: vi.fn().mockResolvedValue(step), respond: vi.fn() };
    render(<Player engine={engine} resumeSessionId="session-shots" />);
    await screen.findByRole('heading', { name: 'The pumpkin patch' });
    expect(picture()?.getAttribute('src')).toContain('gate.png');
  });
  it('lands on the last shot, unannounced, when the same node comes back with a new version', async () => {
    const again = { ...continueStep(), version: '2' };
    await mount(continueStep(), vi.fn().mockResolvedValue(again));
    toLast();
    await waitFor(() => expect(announcer()?.textContent).toContain('Picture 3 of 3'));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(announcer()?.textContent).toBe(''));
    expect(picture()?.getAttribute('src')).toContain('patch.png');
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
  });
  it('lands on the last shot when the node carries Host feedback', async () => {
    const step = withNode({ feedback: { outcome: 'wrong', lines: [{ speakerId: 'mira', text: 'Look at the signs again.' }] } });
    step.presentation = { requires: ['stage.shots@1', 'feedback.lines@1'] };
    await mount(step);
    expect(picture()?.getAttribute('src')).toContain('patch.png');
    expect(announcer()?.textContent).toBe('');
    expect(nextPicture()).toBeNull();
  });
  it('does not cut on the new node from the previous node\'s line index, and re-arms line cuts', async () => {
    const second = clone();
    second.version = '2';
    second.node = { ...second.node, id: 'scene-second', title: 'The second patch', interaction: { type: 'continue' }, task: undefined };
    await mount(continueStep(), vi.fn().mockResolvedValue(second));
    nextSentence(); nextSentence(); nextSentence();
    fireEvent.click(nextPicture()!);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { name: 'The second patch' });
    expect(picture()?.getAttribute('src')).toContain('gate.png');
    nextSentence(); nextSentence();
    expect(picture()?.getAttribute('src')).toContain('path.png');
  });
  it('rejects a Step with shots that does not list stage.shots@1', async () => {
    const step = clone();
    step.presentation = undefined;
    const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn(), respond: vi.fn() };
    render(<Player engine={engine} startRequest={request} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(picture()).toBeNull();
  });
});

describe('shots: failures', () => {
  it('replaces a failed early shot with the poster and keeps Next picture working', async () => {
    await mount(clone());
    fireEvent.error(picture()!);
    expect(picture()?.getAttribute('src')).toBe('https://assets.example/shots/poster.png');
    expect(picture()?.alt).toBe('The pumpkin patch');
    fireEvent.click(nextPicture()!);
    expect(picture()?.getAttribute('src')).toContain('path.png');
  });
  it('labels the fallback with the shot alt when the poster fails too, and the next shot still shows', async () => {
    await mount(clone());
    fireEvent.click(nextPicture()!);
    fireEvent.error(picture()!);
    fireEvent.error(picture()!);
    expect(screen.getByRole('img', { name: 'A path between the pumpkins' })).toBeTruthy();
    fireEvent.click(nextPicture()!);
    expect(picture()?.getAttribute('src')).toContain('patch.png');
  });
  it('drops a failed shot layer and leaves the picture', async () => {
    await mount(clone());
    fireEvent.error(screen.getByRole('img', { name: 'Low mist' }));
    expect(screen.queryByRole('img', { name: 'Low mist' })).toBeNull();
    expect(picture()?.getAttribute('src')).toContain('gate.png');
  });
});

// Feature: staged-scenes, Property 6: tap targets sit only over their own displayed picture.
describe('shots: tap targets (Property 6)', () => {
  const stage = { width: 800, height: 400 };
  const plate = { width: 1600, height: 1200 };
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(stage.width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(stage.height);
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(plate.width);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(plate.height);
  });
  const percent = (value: number) => parseFloat(value.toFixed(4));
  const read = (style: string) => percent(parseFloat(style));
  it('draws no tap target over another shot\'s loaded picture, and the labelled list stands in on the last shot until it loads', async () => {
    await mount(clone());
    fireEvent.load(picture()!);
    expect(tapLayer()).toBeNull();
    fireEvent.click(nextPicture()!);
    fireEvent.load(picture()!);
    expect(tapLayer()).toBeNull();
    fireEvent.click(nextPicture()!);
    expect(tapLayer()).toBeNull();
    expect(list()).toBeTruthy();
  });
  it('places the tap layer in the last picture\'s painted box once it loads', async () => {
    await mount(clone());
    toLast();
    fireEvent.load(picture()!);
    const layer = tapLayer() as HTMLElement;
    expect(layer).toBeTruthy();
    expect(list()).toBeNull();
    const box = pictureBox(stage, plate);
    expect(read(layer.style.left)).toBe(percent(box.left / stage.width * 100));
    expect(read(layer.style.top)).toBe(percent(box.top / stage.height * 100));
    expect(read(layer.style.width)).toBe(percent(box.width / stage.width * 100));
    expect(read(layer.style.height)).toBe(percent(box.height / stage.height * 100));
    const spots = shotsStep.node.interaction.type === 'hotspots' ? shotsStep.node.interaction.spots : [];
    for (const spot of spots) {
      const button = layer.querySelector<HTMLElement>(`[data-spot="${spot.id}"]`)!;
      if (spot.region.shape !== 'rect') continue;
      expect(read(button.style.left)).toBe(percent(spot.region.x * 100));
      expect(read(button.style.top)).toBe(percent(spot.region.y * 100));
    }
  });
  it('never draws tap targets over the poster after the last picture fails; the hotspots are the labelled list', async () => {
    const { respond } = await mount(clone());
    toLast();
    fireEvent.error(picture()!);
    expect(picture()?.getAttribute('src')).toContain('poster.png');
    fireEvent.load(picture()!);
    expect(tapLayer()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Middle sign' }));
    await waitFor(() => expect(respond).toHaveBeenCalledWith('session-shots', expect.objectContaining({ answer: { kind: 'hotspot', hotspotId: 'sign-green' } }), expect.anything()));
  });
  it('answers through the tap layer on the last shot', async () => {
    const { respond } = await mount(clone());
    toLast();
    fireEvent.load(picture()!);
    fireEvent.click(screen.getByRole('button', { name: 'Left sign' }));
    await waitFor(() => expect(respond).toHaveBeenCalledWith('session-shots', expect.objectContaining({ answer: { kind: 'hotspot', hotspotId: 'sign-ripe' } }), expect.anything()));
  });
});

describe('shots: focus after Next picture', () => {
  const matchNarrow = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches, addEventListener: () => {}, removeEventListener: () => {} }));
  it('on a narrow screen moves focus to the labelled list at once', async () => {
    matchNarrow(true);
    await mount(clone());
    toLast();
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Left sign'));
    expect(document.activeElement?.closest('[data-answer-group]')).toBeTruthy();
  });
  it('on a wide screen waits for the picture, then moves focus to the first tap target', async () => {
    matchNarrow(false);
    await mount(clone());
    toLast();
    await settle();
    expect(document.activeElement).toBe(document.body);
    fireEvent.load(picture()!);
    await waitFor(() => expect(document.activeElement?.closest('[data-tap-layer]')).toBeTruthy());
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Left sign');
  });
  it('on a wide screen keeps the child on the spot they chose in the list when the tap layer replaces it', async () => {
    matchNarrow(false);
    await mount(clone());
    toLast();
    await settle();
    act(() => { screen.getByRole('button', { name: 'Right sign' }).focus(); });
    fireEvent.load(picture()!);
    await waitFor(() => expect(tapLayer()).toBeTruthy());
    expect(document.activeElement?.closest('[data-tap-layer]')).toBeTruthy();
    expect(document.activeElement?.getAttribute('data-spot')).toBe('sign-big');
  });
  it('leaves focus where the child put it outside the list while the picture loads', async () => {
    matchNarrow(false);
    await mount(clone());
    toLast();
    await settle();
    const replay = screen.getByRole('button', { name: 'Replay line' });
    act(() => { replay.focus(); });
    fireEvent.load(picture()!);
    await waitFor(() => expect(tapLayer()).toBeTruthy());
    expect(document.activeElement).toBe(replay);
  });
  it('moves focus into a continue node\'s Next', async () => {
    await mount(continueStep());
    toLast();
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Next'));
  });
  it('a line-driven cut never moves focus', async () => {
    await mount(continueStep());
    const before = document.activeElement;
    nextSentence(); nextSentence();
    await settle();
    expect(picture()?.getAttribute('src')).toContain('path.png');
    expect(document.activeElement).toBe(before);
  });
});

describe('shots: review regressions (Kiro pass)', () => {
  const asset = (name: string) => `https://assets.example/shots/${name}.png`;
  it('F1: a failed layer "b" on shot "a" never replaces a healthy shot "a:b" with the poster', async () => {
    await mount(continueStep({ media: { imageUrl: asset('poster'), alt: 'The pumpkin patch', shots: [
      { id: 'a', imageUrl: asset('a'), alt: 'Shot A', layers: [{ id: 'b', imageUrl: asset('fog'), alt: 'Fog B', left: 0, bottom: 0, width: 100 }] },
      { id: 'a:b', imageUrl: asset('ab'), alt: 'Shot AB' },
    ] } }));
    fireEvent.error(screen.getByRole('img', { name: 'Fog B' }));
    fireEvent.click(nextPicture()!);
    expect(picture()?.getAttribute('src')).toBe(asset('ab'));
    expect(picture()?.alt).toBe('Shot AB');
  });
  const ending = (id: string) => continueStep({ type: 'result', id, title: 'The end', ...({ correctFirstTry: 1, total: 1 } as Record<string, unknown>) });
  it('F2: a story-end node with shots shows its first shot and Next picture, then reaches its last shot', async () => {
    await mount(ending('story-end'));
    expect(picture()?.getAttribute('src')).toBe(asset('gate'));
    expect(nextPicture()).toBeTruthy();
    toLast();
    expect(picture()?.getAttribute('src')).toBe(asset('patch'));
    expect(nextPicture()).toBeNull();
  });
  it.each(['story-end', 'lesson-result'])('offers Play again on a staged %s node only on its last shot', async (id) => {
    await mount(ending(id));
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull();
    fireEvent.click(nextPicture()!);
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull();
    fireEvent.click(nextPicture()!);
    expect(screen.getByRole('button', { name: 'Play again' })).toBeTruthy();
  });
  it('keeps the plain completion view for a story-end node without shots', async () => {
    await mount(withNode({ type: 'result', id: 'story-end', title: 'The end', interaction: { type: 'continue' }, task: undefined, media: {}, ...({ correctFirstTry: 1, total: 1 } as Record<string, unknown>) }));
    expect(screen.getByRole('region', { name: 'Story complete' })).toBeTruthy();
    expect(nextPicture()).toBeNull();
    expect(screen.getByRole('button', { name: 'Play again' })).toBeTruthy();
  });
  it('with two Players in one document, the final cut focuses this Player\'s Next, never the other one\'s', async () => {
    const make = (step: Step): Engine => ({ startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn().mockResolvedValue(step), respond: vi.fn().mockResolvedValue(other) });
    const first = render(<Player engine={make(continueStep({ title: 'First' }))} startRequest={request} />);
    const second = render(<Player engine={make(continueStep({ title: 'Second' }))} startRequest={request} />);
    await waitFor(() => expect(first.container.querySelector('h1')?.textContent).toBe('First'));
    await waitFor(() => expect(second.container.querySelector('h1')?.textContent).toBe('Second'));
    // Bring the first Player to its last shot, so it has an answerable Next.
    const press = (container: HTMLElement) => fireEvent.click([...container.querySelectorAll('button')].find((button) => button.textContent === 'Next picture')!);
    press(first.container); press(first.container);
    await settle();
    act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    press(second.container); press(second.container);
    await waitFor(() => expect(second.container.contains(document.activeElement)).toBe(true));
    expect(document.activeElement?.textContent).toBe('Next');
  });
  it('embedded: the last picture loading never takes focus from a Host control outside the shadow root', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
    const hostButton = document.createElement('button');
    hostButton.textContent = 'Host menu';
    const host = document.createElement('div');
    document.body.append(hostButton, host);
    const shadow = host.attachShadow({ mode: 'open' });
    const container = document.createElement('div');
    shadow.append(container);
    const step = clone();
    const engine: Engine = { startSession: vi.fn().mockResolvedValue(step), resumeSession: vi.fn().mockResolvedValue(step), respond: vi.fn().mockResolvedValue(other) };
    render(<Player engine={engine} startRequest={request} />, { container });
    await waitFor(() => expect(shadow.querySelector('h1')?.textContent).toBe(step.node.title));
    const inShadow = (name: string) => [...shadow.querySelectorAll('button')].find((button) => button.textContent === name);
    fireEvent.click(inShadow('Next picture')!);
    fireEvent.click(inShadow('Next picture')!);
    await settle();
    act(() => { hostButton.focus(); });
    fireEvent.load(shadow.querySelector<HTMLImageElement>('img[class*="media"]')!);
    await waitFor(() => expect(shadow.querySelector('[data-tap-layer]')).toBeTruthy());
    expect(document.activeElement).toBe(hostButton);
    hostButton.remove();
    host.remove();
  });
});
