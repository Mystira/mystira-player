import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LanguageExplorer, type LanguagePair } from './LanguageExplorer';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const pair: LanguagePair = {
  sceneId: 'spot_table_after', lineIndex: 0,
  en: { text: 'Same glow, no flame.', audioUrl: '/audio/en/test.mp3' },
  af: { text: 'Dieselfde lig, geen vlam nie.', audioUrl: '/audio/af/test.mp3', words: [
    { text: 'Dieselfde', startMs: 0, endMs: 250 },
    { text: 'lig,', startMs: 300, endMs: 600 },
    { text: 'geen', startMs: 650, endMs: 800 },
    { text: 'vlam', startMs: 850, endMs: 1000 },
    { text: 'nie.', startMs: 1050, endMs: 1250 },
  ] },
  links: [{ en: 'no flame', af: 'geen vlam nie' }],
};

it('replays a paired static clip, reveals the authored phrase link, and stops audio on close', () => {
  const pause = vi.fn();
  const play = vi.fn().mockResolvedValue(undefined);
  const created: string[] = [];
  let sound: { currentTime: number; ontimeupdate?: () => void } | undefined;
  vi.stubGlobal('Audio', class {
    constructor(public src: string) { created.push(src); sound = this; }
    currentTime = 0;
    ontimeupdate?: () => void;
    pause = pause;
    removeAttribute = vi.fn();
    load = vi.fn();
    play = play;
  });
  const onExplore = vi.fn();
  render(<LanguageExplorer pair={pair} locale="af" muted={false} onExplore={onExplore} />);
  expect(screen.queryByText('Dieselfde lig, geen vlam nie.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Vergelyk Engels en Afrikaans' }));
  expect(document.querySelector('[lang="af-ZA"] p')?.textContent).toBe('Dieselfde lig, geen vlam nie.');
  fireEvent.click(screen.getByRole('button', { name: /no flame.*geen vlam nie/i }));
  expect(document.querySelectorAll('[class*="matched"]')).toHaveLength(5);
  fireEvent.click(screen.getByRole('button', { name: 'Hoor Afrikaans weer' }));
  expect(created).toEqual(['/audio/af/test.mp3']);
  expect(play).toHaveBeenCalledOnce();
  expect(onExplore).toHaveBeenCalledTimes(2);
  act(() => { sound!.currentTime = 0.7; sound!.ontimeupdate?.(); });
  expect(document.querySelector('[lang="af-ZA"] [class*="reading"]')?.textContent).toBe('geen');
  fireEvent.click(screen.getByRole('button', { name: 'Vergelyk Engels en Afrikaans' }));
  expect(pause).toHaveBeenCalled();
});

it('stops replay on language switch, mute and unmount', () => {
  const sounds: Array<{ src: string; pause: ReturnType<typeof vi.fn> }> = [];
  vi.stubGlobal('Audio', class {
    pause = vi.fn();
    removeAttribute = vi.fn();
    load = vi.fn();
    play = vi.fn().mockResolvedValue(undefined);
    constructor(public src: string) { sounds.push(this); }
  });
  const onExplore = vi.fn();
  const registerStop = vi.fn();
  const { rerender, unmount } = render(<LanguageExplorer pair={pair} locale="en" muted={false} onExplore={onExplore} registerStop={registerStop} />);
  fireEvent.click(screen.getByRole('button', { name: 'Compare English and Afrikaans' }));
  fireEvent.click(screen.getByRole('button', { name: 'Replay English' }));
  fireEvent.click(screen.getByRole('button', { name: 'Hoor Afrikaans weer' }));
  expect(sounds.map((sound) => sound.src)).toEqual(['/audio/en/test.mp3', '/audio/af/test.mp3']);
  expect(sounds[0]!.pause).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Hoor Afrikaans weer' }).getAttribute('aria-pressed')).toBe('true');
  rerender(<LanguageExplorer pair={pair} locale="en" muted onExplore={onExplore} registerStop={registerStop} />);
  expect(sounds[1]!.pause).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Hoor Afrikaans weer' }).hasAttribute('disabled')).toBe(true);
  unmount();
  expect(onExplore).toHaveBeenCalledTimes(3);
  expect(registerStop).toHaveBeenLastCalledWith(undefined);
});

it('highlights an authored repeated phrase at its exact span', () => {
  const repeated: LanguagePair = {
    sceneId: 'door', lineIndex: 0,
    en: { text: 'Fire, fire!', audioUrl: '/clips/en.mp3' },
    af: { text: 'Vuur, vuur!', audioUrl: '/clips/af.mp3' },
    links: [{ id: 'second', en: 'fire', af: 'vuur', enSpan: { start: 6, end: 10 }, afSpan: { start: 6, end: 10 } }],
  };
  render(<LanguageExplorer pair={repeated} locale="en" muted onExplore={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Compare English and Afrikaans' }));
  fireEvent.click(screen.getByRole('button', { name: /fire.*vuur/i }));
  expect(document.querySelector('[lang="en"] p [class*="matched"]')?.textContent).toBe('fire!');
  expect(document.querySelector('[lang="af-ZA"] p [class*="matched"]')?.textContent).toBe('vuur!');
  expect(document.querySelectorAll('[lang="en"] p [class*="matched"]')).toHaveLength(1);
});

it('uses authored offsets when timing covers only a later word', () => {
  let sound: { currentTime: number; ontimeupdate?: () => void } | undefined;
  vi.stubGlobal('Audio', class {
    constructor(public src: string) { sound = this; }
    currentTime = 0;
    ontimeupdate?: () => void;
    pause = vi.fn();
    removeAttribute = vi.fn();
    load = vi.fn();
    play = vi.fn().mockResolvedValue(undefined);
  });
  const partial: LanguagePair = { ...pair, en: { text: 'First second third', audioUrl: '/clips/en.mp3', words: [
    { text: 'second', start: 6, end: 12, startMs: 100, endMs: 400 },
  ] }, links: [] };
  render(<LanguageExplorer pair={partial} locale="en" muted={false} onExplore={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Compare English and Afrikaans' }));
  fireEvent.click(screen.getByRole('button', { name: 'Replay English' }));
  act(() => { sound!.currentTime = 0.2; sound!.ontimeupdate?.(); });
  expect(document.querySelector('[lang="en"] [class*="reading"]')?.textContent).toBe('second');
});

it('stops the old clip and resets comparison when the host replaces a valid pair', () => {
  const sounds: Array<{ src: string; pause: ReturnType<typeof vi.fn> }> = [];
  vi.stubGlobal('Audio', class {
    pause = vi.fn();
    removeAttribute = vi.fn();
    load = vi.fn();
    play = vi.fn().mockResolvedValue(undefined);
    constructor(public src: string) { sounds.push(this); }
  });
  const { rerender } = render(<LanguageExplorer pair={pair} locale="en" muted={false} onExplore={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Compare English and Afrikaans' }));
  fireEvent.click(screen.getByRole('button', { name: 'Hoor Afrikaans weer' }));
  expect(sounds.at(-1)?.src).toBe('/audio/af/test.mp3');
  rerender(<LanguageExplorer pair={{ ...pair, af: { text: 'Nuwe vertaling.', audioUrl: '/audio/af/new.mp3' } }} locale="en" muted={false} onExplore={vi.fn()} />);
  expect(sounds.at(-1)?.pause).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Compare English and Afrikaans' }).getAttribute('aria-expanded')).toBe('false');
});

it('plays reviewed sound groups, blend and word in order and gates them by age and mute', () => {
  const sounds: Array<{ src: string; onended?: () => void; pause: ReturnType<typeof vi.fn> }> = [];
  vi.stubGlobal('Audio', class {
    onended?: () => void;
    onerror?: () => void;
    pause = vi.fn();
    removeAttribute = vi.fn();
    load = vi.fn();
    play = vi.fn().mockResolvedValue(undefined);
    constructor(public src: string) { sounds.push(this); }
  });
  const learning: LanguagePair = { ...pair, soundSpelling: [{ id: 'vuur', word: 'vuur', ageGroups: ['6-9'],
    sound: { groups: [{ text: 'v', clipUrl: '/v.mp3' }, { text: 'uur', clipUrl: '/uur.mp3' }], blendClipUrl: '/blend.mp3', wordClipUrl: '/vuur.mp3' },
    spell: [...'vuur'].map((letter, index) => ({ letter, clipUrl: `/letter-${index}.mp3` })) }] };
  const view = render(<LanguageExplorer pair={learning} locale="en" ageGroupId="3-5" muted={false} onExplore={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Compare English and Afrikaans' }));
  expect(screen.queryByRole('button', { name: 'Sound it out' })).toBeNull();
  view.rerender(<LanguageExplorer pair={learning} locale="en" ageGroupId="6-9" muted={false} onExplore={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Sound it out' }));
  act(() => { sounds[0]!.onended?.(); sounds[1]!.onended?.(); sounds[2]!.onended?.(); sounds[3]!.onended?.(); });
  expect(sounds.map((sound) => sound.src)).toEqual(['/v.mp3', '/uur.mp3', '/blend.mp3', '/vuur.mp3']);
  fireEvent.click(screen.getByRole('button', { name: 'Spell' }));
  expect(sounds[4]!.src).toBe('/letter-0.mp3');
  view.rerender(<LanguageExplorer pair={learning} locale="en" ageGroupId="3-5" muted={false} onExplore={vi.fn()} />);
  expect(sounds[4]!.pause).toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Sound it out' })).toBeNull();
  view.rerender(<LanguageExplorer pair={learning} locale="en" ageGroupId="6-9" muted={false} onExplore={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Spell' }));
  view.rerender(<LanguageExplorer pair={learning} locale="en" ageGroupId="6-9" muted onExplore={vi.fn()} />);
  expect(sounds[5]!.pause).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Sound it out' }).hasAttribute('disabled')).toBe(true);
});
