import { describe, expect, it } from 'vitest';
import { compileScene } from './compiler';
import { LocalEngine } from './LocalEngine';
import { speechIntent } from './speechIntent';
import type { SceneYaml, StoryYaml } from '../../schema/story-yaml';
// S8 (staged-scenes requirement 13.13, locked 2 December 2026): explicit `lines: []` is silence, absent `lines` is
// unresolved intent. A synthetic story with invented scenes and names; no Fire Door content.

const media = { image: '/hall.webp', audio: null, video: null };
const scene = (id: string, extra: Partial<SceneYaml> = {}): SceneYaml => ({
  id, title: `Title ${id}`, type: 'narrative', active_character: null, description: `Description of ${id}.`,
  next_scene: null, difficulty: null, media, branches: [], metadata: {}, ...extra,
} as SceneYaml);
const story = (scenes: SceneYaml[], extra: Partial<StoryYaml> = {}): StoryYaml => ({
  title: 'Synthetic', description: '', image: '', tags: [], difficulty: 'Easy', session_length: 'Short',
  age_group: '6-9', minimum_age: 6, core_axes: {}, archetypes: [],
  characters: [{ id: 'owl', name: 'Owl', image: null, metadata: {} }], scenes, ...extra,
} as StoryYaml);
const choiceScene = (id: string, extra: Partial<SceneYaml> = {}) => scene(id, {
  type: 'choice', branches: [{ id: 'lamp', choice: 'The lamp', next_scene: null }, { id: 'rug', choice: 'The rug', next_scene: null }], ...extra,
});

describe('speech intent of a Story scene', () => {
  it('tells explicit silence, authored lines and absent lines apart', () => {
    expect(speechIntent({ lines: [] })).toBe('silent');
    expect(speechIntent({ lines: [{ speaker: 'owl', text: 'Hoo.' }] })).toBe('authored');
    expect(speechIntent({})).toBe('unresolved');
  });
});

describe('explicit lines: [] compiles to silence', () => {
  it('gives no line and no Narrator line from the description', () => {
    const silent = scene('quiet', { lines: [] });
    expect(compileScene(silent, story([silent])).lines).toEqual([]);
  });
  it('stays silent beside a recorded scene clip, in every engine mode, and never plays the clip', () => {
    const silent = scene('quiet', { lines: [], media: { ...media, audio: '/scene-clip.mp3' } });
    for (const mode of ['silent', 'demo-narration'] as const) {
      const node = compileScene(silent, story([silent]), [], undefined, undefined, undefined, mode);
      expect(node.lines).toEqual([]);
      expect(JSON.stringify(node)).not.toContain('/scene-clip.mp3');
      expect(JSON.stringify(node)).not.toContain('Description of quiet.');
    }
  });
  it('keeps the explicit task speech, with its clip', () => {
    const silent = scene('quiet', { lines: [], task: { text: 'Find the lamp.', audio: '/task.mp3' } });
    expect(compileScene(silent, story([silent])).task).toEqual({ text: 'Find the lamp.', audioUrl: '/task.mp3' });
  });
  it('keeps practice feedback for a wrong try', () => {
    const silent = choiceScene('pick', { lines: [], practice: { answer: { branch: 'lamp' }, on_wrong: [{ text: 'Look near the light.' }] } });
    const node = compileScene(silent, story([silent]), ['choices']);
    expect(node.lines).toEqual([]);
    expect(node.interaction.type === 'choices' && node.interaction.local).toMatchObject({ feedback: { onWrong: [{ text: 'Look near the light.' }] } });
  });
});

describe('authored lines are unchanged', () => {
  it('compiles each authored line with its speaker and clip, in order, in every engine mode', () => {
    const spoken = scene('talk', { lines: [{ speaker: 'owl', text: 'Hoo.', audio: '/hoo.mp3' }, { speaker: 'narrator', text: 'The owl blinks.' }] });
    for (const mode of ['silent', 'demo-narration'] as const) {
      expect(compileScene(spoken, story([spoken]), [], undefined, undefined, undefined, mode).lines).toEqual([
        { speakerId: 'owl', text: 'Hoo.', audioUrl: '/hoo.mp3' }, { speakerId: 'narrator', text: 'The owl blinks.' },
      ]);
    }
  });
});

describe('absent lines are unresolved', () => {
  it('give no line by default: nothing is derived from the description', () => {
    const open = scene('open', { media: { ...media, audio: '/scene-clip.mp3' } });
    const node = compileScene(open, story([open]));
    expect(node.lines).toEqual([]);
    expect(JSON.stringify(node)).not.toContain('Description of open.');
    expect(JSON.stringify(node)).not.toContain('/scene-clip.mp3');
  });
  it('keep the Narrator line only under the local demo narration, labelled unresolved demo behaviour', () => {
    const open = scene('open', { media: { ...media, audio: '/scene-clip.mp3' } });
    expect(compileScene(open, story([open]), [], undefined, undefined, undefined, 'demo-narration').lines)
      .toEqual([{ speakerId: 'narrator', text: 'Description of open.', audioUrl: '/scene-clip.mp3' }]);
  });
  it('differ from explicit silence for the same scene under the demo narration', () => {
    const open = scene('same');
    const silent = scene('same', { lines: [] });
    const compile = (source: SceneYaml) => compileScene(source, story([source]), [], undefined, undefined, undefined, 'demo-narration').lines;
    expect(compile(open)).toHaveLength(1);
    expect(compile(silent)).toEqual([]);
  });
});

describe('LocalEngine', () => {
  const start = (engine: LocalEngine, activityId = 'Synthetic') => engine.startSession({ activityId, players: [{ type: 'Profile', profileId: 'invented-profile' }] });
  it('is silent for absent lines unless the demo loader asks for the demo narration', async () => {
    const synthetic = story([scene('open')]);
    expect((await start(new LocalEngine(synthetic))).node.lines).toEqual([]);
    expect((await start(new LocalEngine(synthetic, [], undefined, 'demo-narration'))).node.lines).toEqual([{ speakerId: 'narrator', text: 'Description of open.' }]);
  });
  it('keeps a check question while its scene is silent (demo-only limitation: the question is the description)', async () => {
    const check = choiceScene('ask', { lines: [] });
    const synthetic = story([check], { lesson: { id: 'lesson', title: 'Lesson', pieces: [{ id: 'piece', title: 'Piece', scenes: ['ask'] }], checks: [{ id: 'check', questions: [{ id: 'q', scene: 'ask', answer: { branch: 'lamp' } }] }] } } as Partial<StoryYaml>);
    const step = await start(new LocalEngine(synthetic, ['choices'], undefined, 'demo-narration'), 'lesson');
    expect(step.node.type).toBe('check');
    expect(step.node.lines).toEqual([]);
    expect(step.node.type === 'check' && step.node.question).toEqual({ text: 'Description of ask.' });
  });
});
