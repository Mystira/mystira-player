import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { LocalEngine } from './LocalEngine';
import { StoryYamlSchema, type StoryYaml } from '../../schema/story-yaml';
import type { Step } from '../types';
import { checkStep } from '../../schema/step';
import pumpkinGate from '../../../content/manor/pumpkin-gate.story.yaml?raw';

let SPEAKER = '';
const TEACH = 'Paper near heat can catch fire.';
function fixture(): StoryYaml {
  const gate = StoryYamlSchema.parse(parse(pumpkinGate));
  const question = gate.lesson!.checks![0]!.questions[0]!;
  SPEAKER = gate.characters[0]!.id;
  const original = gate.scenes.find((scene) => scene.id === question.scene)!;
  const q1 = { ...original, next_scene: question.research?.[0] ?? original.next_scene, assessment: { question: { speaker: gate.characters[0]!.id, text: 'Which one is a hazard?' }, second_try_wrong: { speaker: gate.characters[0]!.id, text: TEACH, advance: 'next_button' as const } } };
  const q2 = { ...original, id: 'q2_free_coins' };
  return { ...gate, scenes: [...gate.scenes.map((scene) => (scene.id === q1.id ? q1 : scene)), q2], lesson: { ...gate.lesson!, checks: [{ ...gate.lesson!.checks![0]!, questions: [question, { ...question, id: 'q2', scene: q2.id, research: [] }] }] } };
}
let n = 0;
async function send(engine: LocalEngine, step: Step, answer: Parameters<LocalEngine['respond']>[1]['answer']) {
  return engine.respond(step.sessionId, { answerRequestId: `r${n++}`, version: step.version, nodeId: step.node.id, answer });
}
async function toSecondTry(engine: LocalEngine, first: Step) {
  let current = await send(engine, first, { kind: 'choice', choiceId: 'likes' });
  for (const answer of [{ kind: 'choice', choiceId: 'channel' }, { kind: 'hotspot', hotspotId: 'channel_name' }, { kind: 'continue' }, { kind: 'continue' }] as const) current = await send(engine, current, answer);
  return current;
}
const begin = (engine: LocalEngine) => engine.startSession({ activityId: 'pumpkin_gate', players: [{ type: 'Profile', profileId: 'demo_lerato' }], startNodeId: 'assessment' });

describe('LocalEngine assessment wording', () => {
  it('uses the authored question text and speaker, and falls back to the description', async () => {
    const engine = new LocalEngine(fixture(), ['choices', 'hotspots']);
    const first = await begin(engine);
    expect(first.node).toMatchObject({ type: 'check', question: { speakerId: SPEAKER, text: 'Which one is a hazard?' } });
    expect(first.presentation?.requires).toContain('speakers.bound@1');
    expect(checkStep(first)).toMatchObject({ ok: true });
    const plain = await begin(new LocalEngine(StoryYamlSchema.parse(parse(pumpkinGate)), ['choices', 'hotspots']));
    expect(plain.node).toMatchObject({ type: 'check', question: { text: expect.any(String) } });
    expect((plain.node as { question: { speakerId?: string } }).question.speakerId).toBeUndefined();
  });
  it('declares bound questions alongside staged shots', async () => {
    const engine = new LocalEngine(fixture(), ['choices', 'hotspots'], () => ({ shots: [{ id: 'first', imageUrl: '/first.png', alt: 'First picture' }] }));
    const first = await begin(engine);
    expect(first.presentation?.requires).toEqual(['stage.shots@1', 'speakers.bound@1']);
    expect(checkStep(first)).toMatchObject({ ok: true });
  });
  it('sends a first wrong answer to the where-to-look step without scoring', async () => {
    const engine = new LocalEngine(fixture(), ['choices', 'hotspots']);
    const wrong = await send(engine, await begin(engine), { kind: 'choice', choiceId: 'likes' });
    expect(wrong.node).toMatchObject({ type: 'research', step: 'where' });
    const second = await toSecondTry(engine, await begin(engine));
    expect(second.node).toMatchObject({ type: 'check', attempt: 2, scored: false });
  });
  it('shows the teaching line with Next only after a wrong second try, then asks Q2 with the score unchanged', async () => {
    const engine = new LocalEngine(fixture(), ['choices', 'hotspots']);
    const second = await toSecondTry(engine, await begin(engine));
    const teaching = await send(engine, second, { kind: 'choice', choiceId: 'likes' });
    expect(teaching.node).toMatchObject({ type: 'scene', id: `${second.node.id}-teach`, interaction: { type: 'continue', label: 'Next' }, lines: [{ speakerId: SPEAKER, text: TEACH }] });
    expect(teaching.canGoBack).toBe(false);
    expect(JSON.stringify(teaching.node)).not.toContain('correctId');
    await expect(send(engine, teaching, { kind: 'back' })).rejects.toThrow('Back navigation is not allowed');
    const q2 = await send(engine, teaching, { kind: 'continue' });
    expect(q2.node).toMatchObject({ id: 'q2_free_coins', type: 'check', attempt: 1 });
    const result = await send(engine, q2, { kind: 'choice', choiceId: 'who' });
    expect(result.node).toMatchObject({ type: 'result', correctFirstTry: 1, total: 2 });
  });
  it('keeps a correct second try on today\'s route, unscored', async () => {
    const engine = new LocalEngine(fixture(), ['choices', 'hotspots']);
    const second = await toSecondTry(engine, await begin(engine));
    const next = await send(engine, second, { kind: 'choice', choiceId: 'who' });
    expect(next.node).toMatchObject({ id: 'q2_free_coins', type: 'check', attempt: 1 });
    const result = await send(engine, next, { kind: 'choice', choiceId: 'who' });
    expect(result.node).toMatchObject({ type: 'result', correctFirstTry: 1, total: 2 });
  });
  it('counts a correct first try', async () => {
    const engine = new LocalEngine(fixture(), ['choices', 'hotspots']);
    const next = await send(engine, await begin(engine), { kind: 'choice', choiceId: 'who' });
    expect(next.node).toMatchObject({ id: 'q2_free_coins', type: 'check' });
    const done = await send(engine, next, { kind: 'choice', choiceId: 'who' });
    expect(done.node).toMatchObject({ type: 'result', correctFirstTry: 2, total: 2 });
  });
});
