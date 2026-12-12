import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Player } from './Player';
import { LocalEngine } from '../engine/local/LocalEngine';
import type { SceneYaml, StoryYaml } from '../schema/story-yaml';
// S8 through the rendered Player and the local engine, under the demo loader's own setting (`demo-narration`): an
// explicit `lines: []` scene stays silent, while its task and its practice feedback still speak. Synthetic story.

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
  lang = '';
  pitch = 1;
  rate = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}
const speak = vi.fn();
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

const quiet = {
  id: 'pick', title: 'The quiet hall', type: 'choice', active_character: null, description: 'A long description that must never be spoken.',
  next_scene: null, difficulty: null, media: { image: '/hall.webp', audio: '/scene-clip.mp3', video: null }, metadata: {},
  lines: [], task: { text: 'Which one gives light?', audio: '/task.mp3' },
  branches: [{ id: 'lamp', choice: 'The lamp', next_scene: null }, { id: 'rug', choice: 'The rug', next_scene: null }],
  practice: { answer: { branch: 'lamp' }, on_wrong: [{ text: 'Look for something that glows.' }] },
} as unknown as SceneYaml;
const story = {
  title: 'Synthetic', description: '', image: '', tags: [], difficulty: 'Easy', session_length: 'Short', age_group: '6-9',
  minimum_age: 6, core_axes: {}, archetypes: [], characters: [], scenes: [quiet],
} as unknown as StoryYaml;

beforeEach(() => {
  FakeAudio.all = [];
  speak.mockReset();
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn(), getVoices: () => [] });
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('lines: [] renders no dialogue and never plays the scene clip, while the task and wrong-try feedback still speak', async () => {
  const engine = new LocalEngine(story, ['choices'], undefined, 'demo-narration');
  render(<Player engine={engine} startRequest={{ activityId: 'Synthetic', players: [{ type: 'Profile', profileId: 'invented-profile' }] }} initialGesture />);
  await screen.findByRole('heading', { name: 'The quiet hall' });
  await settle();

  expect(screen.getByText('Which one gives light?')).toBeDefined();
  // Audio decision O16: the task clip plays automatically after the gesture, and it is the only audio; the scene clip never plays.
  expect(FakeAudio.all.map((clip) => clip.src)).toEqual(['/task.mp3']);
  fireEvent.click(screen.getByRole('button', { name: 'Replay instruction' }));
  await settle();
  expect(FakeAudio.all.map((clip) => clip.src)).toEqual(['/task.mp3', '/task.mp3']);
  expect(screen.queryByText('A long description that must never be spoken.')).toBeNull();
  expect(screen.queryByText('Narrator')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Replay line' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: /The rug/ }));
  await settle();
  expect(await screen.findByText('Look for something that glows.')).toBeDefined();
  expect(FakeAudio.all.map((clip) => clip.src)).not.toContain('/scene-clip.mp3');
  expect(speak.mock.calls.map(([utterance]) => (utterance as FakeUtterance).text)).not.toContain('A long description that must never be spoken.');
});
