import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { WordTools, type SoundSpellingItem } from './WordTools';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const items: SoundSpellingItem[] = [{ id: 'binne', word: 'binne', ageGroups: ['6-9'],
  sound: { groups: [{ text: 'bin', clipUrl: '/bin.mp3' }, { text: 'ne', clipUrl: '/ne.mp3' }], blendClipUrl: '/blend.mp3', wordClipUrl: '/binne.mp3' },
  spell: [...'binne'].map((letter, index) => ({ letter, clipUrl: `/letter-${index}.mp3` })) }];

function stubAudio(playResult: () => Promise<void>) {
  const sounds: Array<{ src: string; pause: ReturnType<typeof vi.fn>; onended?: () => void }> = [];
  vi.stubGlobal('Audio', class {
    onended?: () => void;
    onerror?: () => void;
    pause = vi.fn();
    removeAttribute = vi.fn();
    load = vi.fn();
    play = vi.fn(playResult);
    constructor(public src: string) { sounds.push(this); }
  });
  return sounds;
}

it('reports a clip that cannot play and clears the message on the next try', async () => {
  let fail = true;
  stubAudio(() => fail ? Promise.reject(new Error('missing')) : Promise.resolve());
  render(<WordTools items={items} locale="en" ageGroupId="6-9" muted={false} onStart={vi.fn()} />);
  const sound = screen.getByRole('button', { name: 'Sound it out' });
  fireEvent.click(sound);
  expect(await screen.findByText('This sound is not available right now.')).toBeTruthy();
  expect(sound.getAttribute('aria-pressed')).toBe('false');
  fail = false;
  fireEvent.click(sound);
  expect(screen.queryByText('This sound is not available right now.')).toBeNull();
  expect(sound.getAttribute('aria-pressed')).toBe('true');
});

it('calls onStart before playing so the host can stop narration', () => {
  const sounds = stubAudio(() => Promise.resolve());
  const onStart = vi.fn(() => expect(sounds).toHaveLength(0));
  render(<WordTools items={items} locale="en" ageGroupId="6-9" muted={false} onStart={onStart} />);
  fireEvent.click(screen.getByRole('button', { name: 'Spell' }));
  expect(onStart).toHaveBeenCalledOnce();
  expect(sounds[0]?.src).toBe('/letter-0.mp3');
});

it('shows nothing outside the authored age groups and stops on mute', () => {
  const sounds = stubAudio(() => Promise.resolve());
  const view = render(<WordTools items={items} locale="en" ageGroupId="10-12" muted={false} onStart={vi.fn()} />);
  expect(view.container.textContent).toBe('');
  view.rerender(<WordTools items={items} locale="en" ageGroupId="6-9" muted={false} onStart={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Sound it out' }));
  view.rerender(<WordTools items={items} locale="en" ageGroupId="6-9" muted onStart={vi.fn()} />);
  expect(sounds[0]?.pause).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Sound it out' }).hasAttribute('disabled')).toBe(true);
});

it('clears the unavailable message on mute', async () => {
  stubAudio(() => Promise.reject(new Error('missing')));
  const view = render(<WordTools items={items} locale="en" ageGroupId="6-9" muted={false} onStart={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Sound it out' }));
  expect(await screen.findByText('This sound is not available right now.')).toBeTruthy();
  view.rerender(<WordTools items={items} locale="en" ageGroupId="6-9" muted onStart={vi.fn()} />);
  expect(screen.queryByText('This sound is not available right now.')).toBeNull();
  expect(screen.getByRole('status').textContent).toBe('');
});

it('labels the controls in Afrikaans', async () => {
  stubAudio(() => Promise.reject(new Error('missing')));
  render(<WordTools items={items} locale="af" ageGroupId="6-9" muted={false} onStart={vi.fn()} />);
  expect(screen.getByRole('button', { name: 'Spel' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Klink dit uit' }));
  expect(await screen.findByText('Hierdie klank is nie nou beskikbaar nie.')).toBeTruthy();
});
