import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Player } from './Player';
import type { Engine, Step } from '../engine/types';
import type { LanguagePair } from './LanguageExplorer';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });
const step: Step = {
  sessionId: 's1', version: '1', ageGroupId: '6-9', players: [], canGoBack: false,
  node: { type: 'scene', id: 'gate', title: 'At the gate', media: {}, characters: [], speakers: [], overlays: [],
    lines: [{ speakerId: 'narrator', text: 'Welcome.', audioUrl: '/en.mp3' }], interaction: { type: 'continue' } },
};
const pair: LanguagePair = { sceneId: 'gate', lineIndex: 0, en: { text: 'Welcome.', audioUrl: '/en.mp3' },
  af: { text: 'Welkom.', audioUrl: '/af.mp3' }, de: { text: 'Willkommen.' }, links: [],
  soundSpelling: [{ id: 'welkom', word: 'Welkom', ageGroups: ['6-9'], spell: [...'welkom'].map((letter) => ({ letter, clipUrl: `/${letter}.mp3` })) }] };
const engineFor = (start: Step): Engine => ({ startSession: vi.fn().mockResolvedValue(start), resumeSession: vi.fn(), respond: vi.fn() });
const request = { activityId: 'story', players: [] };
type FakeSound = { src: string; currentTime: number; duration: number; onplay?: () => void; ontimeupdate?: () => void; pause: ReturnType<typeof vi.fn> };
function stubAudio(duration = Number.NaN) {
  const sounds: FakeSound[] = [];
  vi.stubGlobal('Audio', class {
    currentTime = 0;
    duration = duration;
    onplay?: () => void;
    ontimeupdate?: () => void;
    pause = vi.fn();
    play = vi.fn().mockResolvedValue(undefined);
    constructor(public src: string) { sounds.push(this as unknown as FakeSound); }
  });
  return sounds;
}

describe('second-language selection', () => {
  it('defaults to none and offers the languages other than the story language', async () => {
    stubAudio();
    render(<Player engine={engineFor(step)} startRequest={request} languagePair={() => pair} />);
    const select = await screen.findByRole('combobox', { name: 'Second language' });
    expect((select as HTMLSelectElement).value).toBe('none');
    expect([...(select as HTMLSelectElement).options].map((option) => option.textContent)).toEqual(['None', 'Afrikaans', 'German']);
    expect(screen.queryByRole('button', { name: /^Compare/ })).toBeNull();
  });
  it('opens the chosen comparison and keeps the choice for the browser session', async () => {
    stubAudio();
    const view = render(<Player engine={engineFor(step)} startRequest={request} languagePair={() => pair} />);
    fireEvent.change(await screen.findByRole('combobox', { name: 'Second language' }), { target: { value: 'de' } });
    expect(screen.getByRole('button', { name: 'Compare English and German' })).toBeTruthy();
    expect(sessionStorage.getItem('mp:second-language')).toBe('de');
    view.unmount();
    render(<Player engine={engineFor(step)} startRequest={request} languagePair={() => pair} />);
    expect(await screen.findByRole('button', { name: 'Compare English and German' })).toBeTruthy();
  });
  it('lets an explicit host value win over the stored choice when the player starts', async () => {
    stubAudio();
    sessionStorage.setItem('mp:second-language', 'de');
    const view = render(<Player engine={engineFor(step)} startRequest={request} languagePair={() => pair} secondLanguage="none" />);
    expect(((await screen.findByRole('combobox', { name: 'Second language' })) as HTMLSelectElement).value).toBe('none');
    view.unmount();
    render(<Player engine={engineFor(step)} startRequest={request} languagePair={() => pair} secondLanguage="af" />);
    expect(await screen.findByRole('button', { name: 'Compare English and Afrikaans' })).toBeTruthy();
  });
  it('shows no selector on a check screen', async () => {
    stubAudio();
    const check: Step = { ...step, node: { ...step.node, type: 'check', question: { text: 'Which one?' }, attempt: 1, scored: true,
      interaction: { type: 'choices', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] } } as Step['node'] };
    render(<Player engine={engineFor(check)} startRequest={request} languagePair={() => pair} secondLanguage="de" />);
    await screen.findByRole('button', { name: "That's my answer" });
    expect(screen.queryByRole('combobox', { name: 'Second language' })).toBeNull();
  });
  it('hides the selector when the host supplies no presentation data', async () => {
    stubAudio();
    render(<Player engine={engineFor(step)} startRequest={request} />);
    await screen.findByRole('heading', { name: 'At the gate' });
    expect(screen.queryByRole('combobox', { name: 'Second language' })).toBeNull();
  });
  it('shows Afrikaans word tools below the dialogue when Afrikaans is the story language and nothing is compared', async () => {
    stubAudio();
    const afrikaans: Step = { ...step, node: { ...step.node, lines: [{ speakerId: 'narrator', text: 'Welkom.', audioUrl: '/af.mp3' }] } };
    render(<Player engine={engineFor(afrikaans)} startRequest={request} languagePair={() => pair} locale="af" />);
    expect(await screen.findByRole('button', { name: 'Spel' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Vergelyk/ })).toBeNull();
  });
});

describe('readalong for ordinary recorded dialogue', () => {
  const timed = (endMs: number): Step => ({ ...step, node: { ...step.node, lines: [{ speakerId: 'narrator', text: 'First second', audioUrl: '/line.mp3',
    wordTimings: [{ word: 'First', startMs: 0, endMs: 300 }, { word: 'second', startMs: 350, endMs }] }] } });
  it('follows Step word timings while the clip plays', async () => {
    const sounds = stubAudio(1);
    const view = render(<Player engine={engineFor(timed(950))} startRequest={request} initialGesture />);
    await screen.findByRole('heading', { name: 'At the gate' });
    act(() => { sounds[0]!.currentTime = 0.5; sounds[0]!.ontimeupdate?.(); });
    expect(view.container.querySelector('[class*="readingWord"]')?.textContent).toBe('second');
  });
  it('shows no highlight when the timing was made for a longer clip', async () => {
    const sounds = stubAudio(1);
    const view = render(<Player engine={engineFor(timed(3000))} startRequest={request} initialGesture />);
    await screen.findByRole('heading', { name: 'At the gate' });
    act(() => { sounds[0]!.currentTime = 0.5; sounds[0]!.ontimeupdate?.(); });
    expect(view.container.querySelector('[class*="readingWord"]')).toBeNull();
  });
});
