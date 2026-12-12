import { describe, expect, it } from 'vitest';
import { LocalEngine } from './LocalEngine';
import type { StoryYaml } from '../../schema/story-yaml';
import { StoryYamlSchema } from '../../schema/story-yaml';
import { parse } from 'yaml';
import type { Answer } from '../types';
import { shotsStaging, shotsStep } from '../../schema/fixtures/staged-shots.fixture';
import pumpkinGate from '../../../content/manor/pumpkin-gate.story.yaml?raw';

const story = {
  title: 'Demo', description: '', image: '', tags: [], difficulty: 'Easy', session_length: 'Short',
  age_group: '6-9', minimum_age: 6, core_axes: {}, archetypes: [], characters: [],
  scenes: [
    { id: 'opening', title: 'Opening', type: 'narrative', active_character: null, description: 'Start', next_scene: 'choice', difficulty: null, media: { image: null, audio: null, video: null }, branches: [], metadata: {} },
    { id: 'choice', title: 'Choice', type: 'choice', active_character: null, description: 'Choose', next_scene: null, difficulty: null, media: { image: null, audio: null, video: null }, branches: [{ id: 'yes', choice: 'Yes', next_scene: null }, { id: 'no', choice: 'No', next_scene: null }], metadata: {} },
    { id: 'alternate', title: 'Alternate', type: 'narrative', active_character: null, description: 'Alternate', next_scene: null, difficulty: null, media: { image: null, audio: null, video: null }, branches: [], metadata: {} },
  ],
  lesson: { id: 'lesson', title: 'Lesson', pieces: [{ id: 'piece', title: 'Piece', versions: [
    { id: 'base', scenes: ['opening', 'choice'] }, { id: 'alternate', scenes: ['alternate'] },
  ] }] },
  demo: { profiles: [
    { id: 'base-profile', display_name: 'Base', versions: { piece: 'base' } },
    { id: 'alternate-profile', display_name: 'Alternate', versions: { piece: 'alternate' } },
  ] },
} satisfies StoryYaml;

function start(engine: LocalEngine, profileId: string) {
  return engine.startSession({ activityId: 'lesson', players: [{ type: 'Profile', profileId }] });
}

describe('LocalEngine', () => {
  it('uses the selected profile version', async () => {
    // The fixture's scenes have no authored `lines`; their description is read only under the demo narration.
    const engine = new LocalEngine(story, ['choices'], undefined, 'demo-narration');
    const step = await start(engine, 'alternate-profile');
    expect(step.node.id).toBe('alternate');
    expect(step.node.lines[0]?.text).toBe('Alternate');
  });

  it('maps a demo child switch to the same lesson piece in the other version', () => {
    const engine = new LocalEngine(story, ['choices']);
    expect(engine.demoSceneForProfile('choice', 'alternate-profile')).toBe('alternate');
    expect(engine.demoSceneForProfile('alternate', 'base-profile')).toBe('opening');
  });

  it('starts at a requested scene only when it belongs to the selected profile path', async () => {
    const engine = new LocalEngine(story, ['choices']);
    const selected = await engine.startSession({ activityId: 'lesson', players: [{ type: 'Profile', profileId: 'base-profile' }], startNodeId: 'choice' });
    expect(selected.node.id).toBe('choice');
    expect(selected.canGoBack).toBe(false);
    await expect(engine.startSession({ activityId: 'lesson', players: [{ type: 'Profile', profileId: 'base-profile' }], startNodeId: 'alternate' }))
      .rejects.toMatchObject({ kind: 'notFound' });
  });

  it('accepts supported answers and replays an idempotent request', async () => {
    const engine = new LocalEngine(story, ['choices']);
    const first = await start(engine, 'base-profile');
    const next = await engine.respond(first.sessionId, {
      answerRequestId: 'request-1', version: first.version, nodeId: first.node.id, answer: { kind: 'continue' },
    });
    const replay = await engine.respond(first.sessionId, {
      answerRequestId: 'request-1', version: first.version, nodeId: first.node.id, answer: { kind: 'continue' },
    });
    expect(next.node.id).toBe('choice');
    expect(replay).toBe(next);
  });

  it('returns a conflict with the current step for a stale version', async () => {
    const engine = new LocalEngine(story, ['choices']);
    const first = await start(engine, 'base-profile');
    const current = await engine.respond(first.sessionId, { answerRequestId: 'r1', version: first.version, nodeId: first.node.id, answer: { kind: 'continue' } });
    await expect(engine.respond(first.sessionId, { answerRequestId: 'r2', version: first.version, nodeId: current.node.id, answer: { kind: 'continue' } }))
      .rejects.toMatchObject({ kind: 'conflict', currentStep: current });
  });

  it('supports going back to the previous scene', async () => {
    const engine = new LocalEngine(story, ['choices']);
    const first = await start(engine, 'base-profile');
    const current = await engine.respond(first.sessionId, { answerRequestId: 'r1', version: first.version, nodeId: first.node.id, answer: { kind: 'continue' } });
    const previous = await engine.respond(first.sessionId, { answerRequestId: 'r2', version: current.version, nodeId: current.node.id, answer: { kind: 'back' } });
    expect(previous.node.id).toBe('opening');
    expect(previous.canGoBack).toBe(false);
  });

  it('follows a branch target and returns through actual navigation history', async () => {
    const branching: StoryYaml = { ...story, lesson: undefined, scenes: [
      { ...story.scenes[1]!, branches: [
        { id: 'skip', choice: 'Skip', next_scene: 'alternate' },
        { id: 'first', choice: 'First', next_scene: 'opening' },
      ] },
      story.scenes[0]!, story.scenes[2]!,
    ] };
    const engine = new LocalEngine(branching, ['choices']);
    const first = await engine.startSession({ activityId: 'Demo', players: [{ type: 'Profile', profileId: 'base-profile' }] });
    const next = await engine.respond(first.sessionId, { answerRequestId: 'branch', version: first.version, nodeId: first.node.id, answer: { kind: 'choice', choiceId: 'skip' } });
    expect(next.node.id).toBe('alternate');
    const previous = await engine.respond(first.sessionId, { answerRequestId: 'back', version: next.version, nodeId: next.node.id, answer: { kind: 'back' } });
    expect(previous.node.id).toBe('choice');
  });

  it('does not redirect an explicit target into the selected version', async () => {
    const crossVersion: StoryYaml = {
      ...story,
      scenes: story.scenes.map((scene) => scene.id === 'opening' ? { ...scene, next_scene: 'alternate' } : scene),
    };
    const engine = new LocalEngine(crossVersion);
    const first = await start(engine, 'base-profile');
    await expect(engine.respond(first.sessionId, {
      answerRequestId: 'cross-version', version: first.version, nodeId: first.node.id, answer: { kind: 'continue' },
    })).rejects.toMatchObject({ kind: 'unsupported', message: expect.stringContaining("unavailable scene 'alternate'") });
    expect((await engine.resumeSession(first.sessionId)).node.id).toBe('opening');
  });

  it('keeps the current scene and version when the next interaction is unavailable', async () => {
    const engine = new LocalEngine(story);
    const first = await start(engine, 'base-profile');
    const submission = { answerRequestId: 'unsupported-next', version: first.version, nodeId: first.node.id, answer: { kind: 'continue' as const } };
    await expect(engine.respond(first.sessionId, submission)).rejects.toMatchObject({ kind: 'unsupported' });
    expect(await engine.resumeSession(first.sessionId)).toEqual(first);
    await expect(engine.respond(first.sessionId, submission)).rejects.toMatchObject({ kind: 'unsupported' });
    expect(await engine.resumeSession(first.sessionId)).toEqual(first);
  });

  it('keeps check answers private, scores only the first try, and returns through research', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const engine = new LocalEngine(gate, ['choices', 'hotspots']);
    const first = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_lerato' }], startNodeId: 'assessment' });
    expect(first.node).toMatchObject({ id: 'q1_free_coins', type: 'check', attempt: 1, scored: true });
    expect(first.progress).toEqual({ done: 0, total: 6 });
    expect(first.canGoBack).toBe(false);
    expect(JSON.stringify(first.node)).not.toContain('correctId');
    expect(JSON.stringify(first.node)).not.toContain('"answer"');
    const wrong = await engine.respond(first.sessionId, { answerRequestId: 'wrong', version: first.version, nodeId: first.node.id, answer: { kind: 'choice', choiceId: 'likes' } });
    expect(wrong.node).toMatchObject({ type: 'research', step: 'where', yourAnswer: 'How many likes it has' });
    let current = wrong;
    for (const answer of [{ kind: 'choice', choiceId: 'channel' }, { kind: 'hotspot', hotspotId: 'channel_name' }, { kind: 'continue' }, { kind: 'continue' }] as const) {
      current = await engine.respond(current.sessionId, { answerRequestId: `research-${current.node.id}`, version: current.version, nodeId: current.node.id, answer });
    }
    expect(current.node).toMatchObject({ type: 'check', attempt: 2, scored: false });
    expect(current.canGoBack).toBe(false);
    const result = await engine.respond(current.sessionId, { answerRequestId: 'follow-up', version: current.version, nodeId: current.node.id, answer: { kind: 'choice', choiceId: 'who' } });
    expect(result.node).toMatchObject({ type: 'result', correctFirstTry: 0, total: 1 });
    expect(await engine.respond(current.sessionId, { answerRequestId: 'follow-up', version: current.version, nodeId: current.node.id, answer: { kind: 'choice', choiceId: 'who' } })).toEqual(result);
    const direct = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_lerato' }], startNodeId: 'assessment' });
    const scored = await engine.respond(direct.sessionId, { answerRequestId: 'correct', version: direct.version, nodeId: direct.node.id, answer: { kind: 'choice', choiceId: 'who' } });
    expect(scored.node).toMatchObject({ type: 'result', correctFirstTry: 1, total: 1 });
  });

  it('offers an unscored second try when a check has no research scenes', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const noResearch: StoryYaml = { ...gate, lesson: { ...gate.lesson!, checks: gate.lesson!.checks!.map((check) => ({ ...check, questions: check.questions.map((question) => ({ ...question, research: [] })) })) } };
    const engine = new LocalEngine(noResearch, ['choices', 'hotspots']);
    const first = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_lerato' }], startNodeId: 'assessment' });
    const followUp = await engine.respond(first.sessionId, { answerRequestId: 'wrong-no-research', version: first.version, nodeId: first.node.id, answer: { kind: 'choice', choiceId: 'likes' } });
    expect(followUp.node).toMatchObject({ id: first.node.id, type: 'check', attempt: 2, scored: false });
  });

  it('keeps every question unscored in a direct follow-up session', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const question = gate.lesson!.checks![0]!.questions[0]!;
    const secondScene = { ...gate.scenes.find((scene) => scene.id === question.scene)!, id: 'q2_free_coins' };
    const twoQuestions: StoryYaml = { ...gate, scenes: [...gate.scenes, secondScene], lesson: { ...gate.lesson!, checks: [{ ...gate.lesson!.checks![0]!, questions: [question, { ...question, id: 'q2', scene: secondScene.id, research: [] }] }] } };
    const engine = new LocalEngine(twoQuestions, ['choices', 'hotspots']);
    const first = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_lerato' }], startNodeId: 'follow-up' });
    expect(first.node).toMatchObject({ type: 'check', attempt: 2, scored: false });
    const next = await engine.respond(first.sessionId, { answerRequestId: 'q1', version: first.version, nodeId: first.node.id, answer: { kind: 'choice', choiceId: 'who' } });
    expect(next.node).toMatchObject({ id: 'q2_free_coins', type: 'check', attempt: 2, scored: false });
    const result = await engine.respond(next.sessionId, { answerRequestId: 'q2', version: next.version, nodeId: next.node.id, answer: { kind: 'choice', choiceId: 'who' } });
    expect(result.node).toMatchObject({ type: 'result', correctFirstTry: 0, total: 2 });
  });

  it('completes the fixed-profile choice and hotspot preview before an unsupported inspect scene', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const engine = new LocalEngine(gate, ['choices', 'hotspots']);
    const first = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_lerato' }], startNodeId: engine.demoPracticeEntry() });
    const hotspot = await engine.respond(first.sessionId, { answerRequestId: 'choice', version: first.version, nodeId: first.node.id, answer: { kind: 'choice', choiceId: 'video' } });
    expect(hotspot.node.id).toBe('how_know_find');
    const end = await engine.respond(hotspot.sessionId, { answerRequestId: 'hotspot', version: hotspot.version, nodeId: hotspot.node.id, answer: { kind: 'hotspot', hotspotId: 'crow' } });
    expect(end.node).toMatchObject({ id: 'story-end', type: 'result' });
  });

  it('mixes sequence items once per session, rejects malformed answers, and completes the chosen piece', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const engine = new LocalEngine(gate, ['choices', 'hotspots', 'sequence']);
    const first = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_daan' }], startNodeId: 'how_know_teach' });
    expect(first.node.interaction.type).toBe('sequence');
    if (first.node.interaction.type !== 'sequence') throw new Error('Expected sequence');
    const displayed = first.node.interaction.items.map((item) => item.id);
    expect(displayed).not.toEqual(['eye', 'book', 'ear']);
    expect((await engine.resumeSession(first.sessionId)).node.interaction).toEqual(first.node.interaction);
    await expect(engine.respond(first.sessionId, { answerRequestId: 'duplicate', version: first.version, nodeId: first.node.id, answer: { kind: 'sequence', itemIds: ['eye', 'eye', 'ear'] } })).rejects.toMatchObject({ kind: 'unsupported' });
    const wrong = await engine.respond(first.sessionId, { answerRequestId: 'wrong', version: first.version, nodeId: first.node.id, answer: { kind: 'sequence', itemIds: ['ear', 'book', 'eye'] } });
    expect(wrong.node.id).toBe(first.node.id);
    const done = await engine.respond(first.sessionId, { answerRequestId: 'correct', version: first.version, nodeId: first.node.id, answer: { kind: 'sequence', itemIds: ['eye', 'book', 'ear'] } });
    expect(done.node).toMatchObject({ type: 'result', title: 'Piece complete' });
  });

  it('plays all five fixed-profile pieces and stops before the separate assessment', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const engine = new LocalEngine(gate, ['choices', 'hotspots', 'sequence', 'inspect']);
    let step = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_lerato' }] });
    const visited: string[] = [];
    for (let index = 0; index < 25 && step.node.id !== 'story-end'; index += 1) {
      visited.push(step.node.id);
      const interaction = step.node.interaction;
      let answer: Answer;
      switch (interaction.type) {
        case 'continue': answer = { kind: 'continue' }; break;
        case 'choices': answer = { kind: 'choice', choiceId: step.node.type === 'check' ? 'who' : interaction.local?.correctId ?? interaction.options[0]!.id }; break;
        case 'hotspots': answer = { kind: 'hotspot', hotspotId: interaction.local?.correctId ?? interaction.spots[0]!.id }; break;
        case 'sequence': answer = { kind: 'sequence', itemIds: interaction.local?.order ?? interaction.items.map((item) => item.id) }; break;
        case 'inspect': answer = { kind: 'inspect', partIds: interaction.local?.flagged ?? interaction.document.parts.slice(0, interaction.minMarks ?? 1).map((part) => part.id) }; break;
        default: throw new Error(`Unexpected interaction ${interaction.type}`);
      }
      step = await engine.respond(step.sessionId, { answerRequestId: `full-${index}`, version: step.version, nodeId: step.node.id, answer });
    }
    expect(visited).toContain('what_do_they_want');
    expect(visited).toContain('ask_a_grown_up');
    expect(visited).not.toContain('q1_free_coins');
    expect(step.node.id).toBe('story-end');
    expect(step.node.title).toBe('The End');
    const assessment = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_lerato' }], startNodeId: 'assessment' });
    expect(assessment.node).toMatchObject({ id: 'q1_free_coins', type: 'check' });
  });

  it('continues a fixed-profile lesson from authored practice and inspect scene IDs', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const engine = new LocalEngine(gate, ['choices', 'hotspots', 'sequence', 'inspect']);
    const players = [{ type: 'Profile' as const, profileId: 'demo_lerato' }];
    const practice = await engine.startSession({ activityId: 'pumpkin_gate', players, startNodeId: 'who_said_it' });
    const hotspot = await engine.respond(practice.sessionId, { answerRequestId: 'lesson-choice', version: practice.version, nodeId: practice.node.id, answer: { kind: 'choice', choiceId: 'video' } });
    expect(hotspot.node.id).toBe('how_know_find');

    const inspect = await engine.startSession({ activityId: 'pumpkin_gate', players, startNodeId: 'what_do_they_want' });
    const next = await engine.respond(inspect.sessionId, { answerRequestId: 'lesson-inspect', version: inspect.version, nodeId: inspect.node.id, answer: { kind: 'inspect', partIds: ['link', 'price'] } });
    expect(next.node.id).toBe('who_else_says_it');
  });

  it('lets the child-chosen profile complete all five lesson pieces in any order', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const engine = new LocalEngine(gate, ['choices', 'hotspots', 'sequence', 'inspect']);
    const pieces = engine.demoPiecesForProfile('demo_daan');
    expect(pieces).toHaveLength(5);
    for (const [index, piece] of [...pieces].reverse().entries()) {
      const first = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_daan' }], startNodeId: piece.startSceneId });
      const interaction = first.node.interaction;
      let answer: Answer;
      switch (interaction.type) {
        case 'choices': answer = { kind: 'choice', choiceId: interaction.local?.correctId ?? interaction.options[0]!.id }; break;
        case 'sequence': answer = { kind: 'sequence', itemIds: interaction.local?.order ?? interaction.items.map((item) => item.id) }; break;
        case 'inspect': answer = { kind: 'inspect', partIds: interaction.local?.flagged ?? [] }; break;
        default: throw new Error(`Unexpected lesson interaction ${interaction.type}`);
      }
      const end = await engine.respond(first.sessionId, { answerRequestId: `piece-${index}`, version: first.version, nodeId: first.node.id, answer });
      expect(end.node).toMatchObject({ id: 'story-end', title: 'Piece complete' });
    }
  });

  it('validates inspect answers, keeps incorrect practice local, and completes the chosen piece', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const engine = new LocalEngine(gate, ['inspect']);
    const first = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_daan' }], startNodeId: engine.demoInspectEntry() });
    expect(first.node.interaction).toMatchObject({ type: 'inspect', minMarks: 1, local: { flagged: ['link', 'price'] } });
    await expect(engine.respond(first.sessionId, { answerRequestId: 'empty', version: first.version, nodeId: first.node.id, answer: { kind: 'inspect', partIds: [] } })).rejects.toMatchObject({ kind: 'unsupported' });
    await expect(engine.respond(first.sessionId, { answerRequestId: 'dup', version: first.version, nodeId: first.node.id, answer: { kind: 'inspect', partIds: ['link', 'link'] } })).rejects.toMatchObject({ kind: 'unsupported' });
    const wrong = await engine.respond(first.sessionId, { answerRequestId: 'extra', version: first.version, nodeId: first.node.id, answer: { kind: 'inspect', partIds: ['sender', 'link', 'price'] } });
    expect(wrong.node.id).toBe(first.node.id);
    const done = await engine.respond(first.sessionId, { answerRequestId: 'correct', version: first.version, nodeId: first.node.id, answer: { kind: 'inspect', partIds: ['price', 'link'] } });
    expect(done.node).toMatchObject({ type: 'result', title: 'Piece complete' });
  });

  it('keeps inspect check keys private and scores an explicit empty answer', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const original = gate.scenes.find((scene) => scene.id === 'q1_free_coins')!;
    const inspectScene: StoryYaml['scenes'][number] = { ...original, branches: [], practice: undefined, interaction: { kind: 'inspect', min_marks: 0, document: { kind: 'sign', title: 'A safe notice', parts: ['a', 'b', 'c'].map((id) => ({ id, role: 'text', text: id })) } } };
    const checkStory: StoryYaml = { ...gate, scenes: gate.scenes.map((scene) => scene.id === original.id ? inspectScene : scene), lesson: { ...gate.lesson!, checks: [{ ...gate.lesson!.checks![0]!, questions: [{ id: 'q1', scene: original.id, answer: { parts: [] }, research: [] }] }] } };
    const engine = new LocalEngine(checkStory, ['choices', 'hotspots', 'inspect']);
    const first = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_daan' }], startNodeId: 'assessment' });
    expect(first.node).toMatchObject({ type: 'check', interaction: { type: 'inspect', minMarks: 0 } });
    expect(JSON.stringify(first.node)).not.toContain('"flagged"');
    expect(JSON.stringify(first.node)).not.toContain('"answer"');
    const result = await engine.respond(first.sessionId, { answerRequestId: 'empty', version: first.version, nodeId: first.node.id, answer: { kind: 'inspect', partIds: [] } });
    expect(result.node).toMatchObject({ type: 'result', correctFirstTry: 1, total: 1 });
  });

  it('keeps sequence check answers private and scores only the first confirmed try', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const original = gate.scenes.find((scene) => scene.id === 'q1_free_coins')!;
    const sequenceScene: StoryYaml['scenes'][number] = { ...original, branches: [], practice: undefined, interaction: { kind: 'sequence', items: [
      { id: 'eye', label: 'Saw it' }, { id: 'book', label: 'Read it' }, { id: 'ear', label: 'Heard it' },
    ] } };
    const sequenceStory: StoryYaml = { ...gate, scenes: gate.scenes.map((scene) => scene.id === original.id ? sequenceScene : scene), lesson: { ...gate.lesson!, checks: [{ ...gate.lesson!.checks![0]!, questions: [{ id: 'q1', scene: original.id, answer: { order: ['eye', 'book', 'ear'] }, research: [] }] }] } };
    const engine = new LocalEngine(sequenceStory, ['choices', 'hotspots', 'sequence']);
    const first = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_daan' }], startNodeId: 'assessment' });
    expect(first.node).toMatchObject({ type: 'check', attempt: 1, scored: true });
    expect(JSON.stringify(first.node)).not.toContain('"answer"');
    expect(JSON.stringify(first.node)).not.toContain('"order"');
    const retry = await engine.respond(first.sessionId, { answerRequestId: 'wrong', version: first.version, nodeId: first.node.id, answer: { kind: 'sequence', itemIds: ['ear', 'book', 'eye'] } });
    expect(retry.node).toMatchObject({ type: 'check', attempt: 2, scored: false });
    const result = await engine.respond(retry.sessionId, { answerRequestId: 'correct-second', version: retry.version, nodeId: retry.node.id, answer: { kind: 'sequence', itemIds: ['eye', 'book', 'ear'] } });
    expect(result.node).toMatchObject({ type: 'result', correctFirstTry: 0, total: 1 });
    const direct = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_daan' }], startNodeId: 'assessment' });
    const scored = await engine.respond(direct.sessionId, { answerRequestId: 'correct-first', version: direct.version, nodeId: direct.node.id, answer: { kind: 'sequence', itemIds: ['eye', 'book', 'ear'] } });
    expect(scored.node).toMatchObject({ type: 'result', correctFirstTry: 1, total: 1 });
  });

  it('finishes a child-chosen piece when its authored next scene belongs to a different profile version', async () => {
    const gate = StoryYamlSchema.parse(parse(pumpkinGate));
    const engine = new LocalEngine(gate, ['choices', 'hotspots']);
    const first = await engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_daan' }], startNodeId: engine.demoPracticeEntry() });
    expect(first.node.id).toBe('who_said_it');
    const completed = await engine.respond(first.sessionId, { answerRequestId: 'piece-done', version: first.version, nodeId: first.node.id, answer: { kind: 'choice', choiceId: 'video' }, wrongTries: 1 });
    expect(completed.node).toMatchObject({ type: 'result', title: 'Piece complete' });
  });

  it('finishes a continue-only path and allows Back from the end view', async () => {
    const engine = new LocalEngine(story);
    const first = await start(engine, 'alternate-profile');
    const end = await engine.respond(first.sessionId, { answerRequestId: 'finish', version: first.version, nodeId: first.node.id, answer: { kind: 'continue' } });
    expect(end.node.type).toBe('result');
    expect(end.progress).toEqual({ done: 1, total: 1 });
    const returned = await engine.respond(first.sessionId, { answerRequestId: 'return', version: end.version, nodeId: end.node.id, answer: { kind: 'back' } });
    expect(returned.node.id).toBe('alternate');
  });

  it('marks both sides of a profile-specific version as different', async () => {
    const withRationale: StoryYaml = { ...story, demo: { profiles: story.demo!.profiles.map((profile) => ({ ...profile, rationale: { piece: 'Chosen for this profile.' } })) } };
    const engine = new LocalEngine(withRationale, ['choices']);
    expect((await start(engine, 'base-profile')).node.rationale?.differs).toBe(true);
    expect((await start(engine, 'alternate-profile')).node.rationale?.differs).toBe(true);
  });

  it('preserves replay, conflict, progress and Back invariants across linear path lengths', async () => {
    for (let length = 1; length <= 12; length += 1) {
      const linear: StoryYaml = {
        ...story, lesson: undefined,
        scenes: Array.from({ length }, (_, index) => ({
          ...story.scenes[0]!, id: `scene-${index}`, title: `Scene ${index}`,
          next_scene: index + 1 < length ? `scene-${index + 1}` : null,
        })),
      };
      const engine = new LocalEngine(linear);
      let current = await engine.startSession({ activityId: 'Demo', players: [{ type: 'Profile', profileId: 'base-profile' }] });
      for (let index = 0; index < length; index += 1) {
        const submission = { answerRequestId: `length-${length}-step-${index}`, version: current.version, nodeId: current.node.id, answer: { kind: 'continue' as const } };
        const next = await engine.respond(current.sessionId, submission);
        expect(next.progress).toEqual({ done: index + 1, total: length });
        expect(await engine.respond(current.sessionId, submission)).toBe(next);
        expect(await engine.resumeSession(current.sessionId)).toEqual(next);
        await expect(engine.respond(current.sessionId, { ...submission, answerRequestId: `stale-${index}`, nodeId: next.node.id }))
          .rejects.toMatchObject({ kind: 'conflict', currentStep: next });
        current = next;
      }
      expect(current.node.type).toBe('result');
      const back = await engine.respond(current.sessionId, { answerRequestId: `back-${length}`, version: current.version, nodeId: current.node.id, answer: { kind: 'back' } });
      expect(back.node.id).toBe(`scene-${length - 1}`);
    }
  });

  it('lets a child-chooses profile select lesson pieces without forcing fixed order', async () => {
    const choosing: StoryYaml = {
      ...story,
      scenes: story.scenes.map((scene) => scene.id === 'opening' ? { ...scene, next_scene: 'alternate' } : scene),
      lesson: { id: 'lesson', title: 'Lesson', pieces: [
        { id: 'first', title: 'First piece', scenes: ['opening'] },
        { id: 'second', title: 'Second piece', scenes: ['alternate'] },
      ], checks: [{ id: 'assessment', questions: [{ id: 'q1', scene: 'choice', answer: { branch: 'yes' } }] }] },
      demo: { profiles: [{ id: 'chooser', display_name: 'Chooser', order: 'child_chooses' }] },
    };
    const engine = new LocalEngine(choosing);
    expect(engine.demoPiecesForProfile('chooser')).toEqual([
      { id: 'first', title: 'First piece', startSceneId: 'opening' },
      { id: 'second', title: 'Second piece', startSceneId: 'alternate' },
    ]);
    await expect(start(engine, 'chooser')).rejects.toMatchObject({ kind: 'unsupported', message: expect.stringContaining('Choose a lesson piece') });
    const secondFirst = await engine.startSession({ activityId: 'lesson', players: [{ type: 'Profile', profileId: 'chooser' }], startNodeId: 'alternate' });
    expect(secondFirst.node.id).toBe('alternate');
    const secondEnd = await engine.respond(secondFirst.sessionId, { answerRequestId: 'second-end', version: secondFirst.version, nodeId: secondFirst.node.id, answer: { kind: 'continue' } });
    expect(secondEnd.node.type).toBe('result');
    expect(secondEnd.node.title).toBe('Piece complete');
    const firstNext = await engine.startSession({ activityId: 'lesson', players: [{ type: 'Profile', profileId: 'chooser' }], startNodeId: 'opening' });
    expect(firstNext.node.id).toBe('opening');
    const firstEnd = await engine.respond(firstNext.sessionId, { answerRequestId: 'first-end', version: firstNext.version, nodeId: firstNext.node.id, answer: { kind: 'continue' } });
    expect(firstEnd.node.type).toBe('result');
  });
});

describe('LocalEngine staged shots', () => {
  const staging = (scene: { id: string }) => shotsStaging(scene.id === 'opening' ? shotsStep.node.id : scene.id);
  const shotsEngine = () => new LocalEngine({ ...story, scenes: story.scenes.map((scene) => scene.id === 'opening' ? { ...scene, id: shotsStep.node.id, next_scene: 'choice', lines: shotsStep.node.lines.map((line) => ({ speaker: line.speakerId, text: line.text })) } : scene), lesson: { ...story.lesson, pieces: [{ id: 'piece', title: 'Piece', versions: [{ id: 'base', scenes: [shotsStep.node.id, 'choice'] }, { id: 'alternate', scenes: ['alternate'] }] }] } }, ['choices'], staging);
  it('carries the staged shots and asks for stage.shots@1', async () => {
    const step = await start(shotsEngine(), 'base-profile');
    expect(step.node.media.shots?.map((shot) => shot.id)).toEqual(['shot-gate', 'shot-path', 'shot-patch']);
    expect(step.presentation).toEqual({ requires: ['stage.shots@1'] });
  });
  it('sends nothing answer-bearing with the shots', async () => {
    const step = await start(shotsEngine(), 'base-profile');
    const text = JSON.stringify(step);
    for (const key of ['"answer"', '"local"', 'correctId']) expect(text).not.toContain(key);
  });
  it('leaves a scene with no staged shots without media.shots or presentation', async () => {
    const step = await start(new LocalEngine(story, ['choices']), 'base-profile');
    expect(step.node.media.shots).toBeUndefined();
    expect(step.presentation).toBeUndefined();
  });
  it('rejects invalid staged shots as a server error, never repairing them', async () => {
    const bad = new LocalEngine(story, ['choices'], () => ({ shots: [{ id: 'a', imageUrl: '/a.png', alt: 'A' }, { id: 'a', imageUrl: '/b.png', alt: 'B' }] }));
    await expect(start(bad, 'base-profile')).rejects.toMatchObject({ kind: 'server' });
  });
});