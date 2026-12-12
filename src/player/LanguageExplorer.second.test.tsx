import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LanguageExplorer, type LanguagePair } from './LanguageExplorer';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const pair: LanguagePair = {
  sceneId: 'spot_table', lineIndex: 0,
  en: { text: 'Same glow, no flame.', audioUrl: '/en.mp3' },
  af: { text: 'Dieselfde lig, geen vlam nie.', audioUrl: '/af.mp3', words: [
    { text: 'Dieselfde', startMs: 0, endMs: 250 }, { text: 'lig,', startMs: 300, endMs: 600 },
    { text: 'geen', startMs: 650, endMs: 800 }, { text: 'vlam', startMs: 850, endMs: 1000 }, { text: 'nie.', startMs: 1050, endMs: 1250 },
  ] },
  de: { text: 'Gleiches Leuchten, keine Flamme.' },
  links: [{ en: 'no flame', af: 'geen vlam nie' }],
  soundSpelling: [{ id: 'vlam', word: 'vlam', ageGroups: ['6-9'], spell: [...'vlam'].map((letter) => ({ letter, clipUrl: `/${letter}.mp3` })) }],
};
function stubSpeech(voices: { lang: string }[] = [{ lang: 'de-DE' }]) {
  const speak = vi.fn();
  const cancel = vi.fn();
  const listeners: Array<() => void> = [];
  const synth = { speak, cancel, voices, getVoices: () => synth.voices,
    addEventListener: (_: string, listener: () => void) => { listeners.push(listener); }, removeEventListener: vi.fn() };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; onend?: () => void; onerror?: () => void; constructor(public text: string) {} });
  return { speak, cancel, synth, voicesChanged: () => listeners.forEach((listener) => listener()) };
}

describe('German as the second language', () => {
  it('compares English with German and hides the English-Afrikaans links and Afrikaans word tools', () => {
    stubSpeech();
    render(<LanguageExplorer pair={pair} locale="en" second="de" ageGroupId="6-9" muted={false} onExplore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Compare English and German' }));
    expect(document.querySelector('[lang="de-DE"] p')?.textContent).toBe('Gleiches Leuchten, keine Flamme.');
    expect(document.querySelector('[lang="af-ZA"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /no flame/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Spell' })).toBeNull();
  });
  it('speaks German with the de-DE browser voice and cancels it on close', () => {
    const { speak, cancel } = stubSpeech();
    const onExplore = vi.fn();
    render(<LanguageExplorer pair={pair} locale="en" second="de" muted={false} onExplore={onExplore} />);
    fireEvent.click(screen.getByRole('button', { name: 'Compare English and German' }));
    const replay = screen.getByRole('button', { name: 'Deutsch noch einmal hören' });
    fireEvent.click(replay);
    expect(speak).toHaveBeenCalledOnce();
    expect(speak.mock.calls[0]![0]).toMatchObject({ text: 'Gleiches Leuchten, keine Flamme.', lang: 'de-DE' });
    expect(replay.getAttribute('aria-pressed')).toBe('true');
    expect(onExplore).toHaveBeenCalledTimes(2);
    cancel.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Compare English and German' }));
    expect(cancel).toHaveBeenCalled();
  });
  it('disables German replay and says so when the device has no speech voice', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    render(<LanguageExplorer pair={pair} locale="en" second="de" muted={false} onExplore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Compare English and German' }));
    expect(screen.getByRole('button', { name: 'Deutsch noch einmal hören' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('No German voice on this device.')).toBeTruthy();
  });
  it('treats a speech API with no German voice as no voice, and enables replay when one arrives', () => {
    const { speak, synth, voicesChanged } = stubSpeech([{ lang: 'en-US' }]);
    render(<LanguageExplorer pair={pair} locale="en" second="de" muted={false} onExplore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Compare English and German' }));
    const replay = screen.getByRole('button', { name: 'Deutsch noch einmal hören' });
    expect(replay.hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('No German voice on this device.')).toBeTruthy();
    fireEvent.click(replay);
    expect(speak).not.toHaveBeenCalled();
    act(() => { synth.voices = [{ lang: 'de_DE' }]; voicesChanged(); });
    expect(replay.hasAttribute('disabled')).toBe(false);
    expect(screen.queryByText('No German voice on this device.')).toBeNull();
  });
  it('hides Afrikaans word tools when an Afrikaans story is compared with German', () => {
    stubSpeech();
    render(<LanguageExplorer pair={pair} locale="af" second="de" ageGroupId="6-9" muted={false} onExplore={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Vergelyk Afrikaans en Duits' }));
    expect(document.querySelector('[lang="af-ZA"] p')?.textContent).toBe('Dieselfde lig, geen vlam nie.');
    expect(screen.queryByRole('button', { name: 'Spel' })).toBeNull();
  });
  it('renders nothing when the requested second language is missing from the pair', () => {
    const view = render(<LanguageExplorer pair={{ ...pair, de: undefined }} locale="en" second="de" muted={false} onExplore={vi.fn()} />);
    expect(view.container.textContent).toBe('');
  });
});

it('suppresses the replay highlight when the clip is shorter than its timing', () => {
  const sounds: Array<{ currentTime: number; duration: number; ontimeupdate?: () => void }> = [];
  vi.stubGlobal('Audio', class {
    currentTime = 0;
    duration = 0.5;
    ontimeupdate?: () => void;
    pause = vi.fn();
    removeAttribute = vi.fn();
    load = vi.fn();
    play = vi.fn().mockResolvedValue(undefined);
    constructor(public src: string) { sounds.push(this); }
  });
  render(<LanguageExplorer pair={pair} locale="af" muted={false} onExplore={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Vergelyk Engels en Afrikaans' }));
  fireEvent.click(screen.getByRole('button', { name: 'Hoor Afrikaans weer' }));
  act(() => { sounds[0]!.currentTime = 0.7; sounds[0]!.ontimeupdate?.(); });
  expect(document.querySelector('[lang="af-ZA"] [class*="reading"]')).toBeNull();
  act(() => { sounds[0]!.duration = 1.25; sounds[0]!.ontimeupdate?.(); });
  expect(document.querySelector('[lang="af-ZA"] [class*="reading"]')?.textContent).toBe('geen');
});
