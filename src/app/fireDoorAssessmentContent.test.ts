import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import fireDoorYaml from '../../content/manor/fire-door.story.yaml?raw';
import { LocalEngine } from '../engine/local/LocalEngine';
import { StoryYamlSchema } from '../schema/story-yaml';
import type { Answer, Step } from '../engine/types';

const story = StoryYamlSchema.parse(parse(fireDoorYaml));
const scene = (id: string) => story.scenes.find((item) => item.id === id)!;

function approvedAnswer(step: Step): Answer {
  const interaction = step.node.interaction;
  if (interaction.type === 'continue') return { kind: 'continue' };
  if (interaction.type === 'choices') return { kind: 'choice', choiceId: interaction.local!.correctId };
  if (interaction.type === 'hotspots') return { kind: 'hotspot', hotspotId: interaction.local!.correctId };
  throw new Error(`No approved answer for ${step.node.id}`);
}

describe('Fire Door assessment content supported by the current Player YAML', () => {
  it('binds all three exact Ghost questions and second-wrong teaching lines from Story v2', () => {
    expect(['q1', 'q2', 'q3'].map((id) => scene(id).assessment)).toEqual([
      { question: { speaker: 'ghost', text: 'Which one is a fire hazard?' }, second_try_wrong: { speaker: 'ghost', text: 'It is the recipe papers. Paper near heat can catch fire.', advance: 'next_button' } },
      { question: { speaker: 'ghost', text: 'Pick a meeting place.' }, second_try_wrong: { speaker: 'ghost', text: 'It is the well by the gate. Meet outside, away from the building.', advance: 'next_button' } },
      { question: { speaker: 'ghost', text: 'What do you do?' }, second_try_wrong: { speaker: 'ghost', text: 'Crawl low to the door. Smoke goes up, so stay low.', advance: 'next_button' } },
    ]);
    expect(scene('result').result_feedback?.by_first_try_correct).toEqual({
      '0': { speaker: 'ghost', text: 'You found out every answer yourself. Now you know all three steps.' },
      '1-2': { speaker: 'ghost', text: 'You knew some straight away, and you found out the rest yourself.' },
      '3': { speaker: 'ghost', text: 'You knew all three steps on the first try.' },
    });
  });

  it('keeps a second wrong answer in each question on an explicit teaching Next, then reaches result', async () => {
    const engine = new LocalEngine(story, ['choices', 'hotspots', 'sequence', 'inspect']);
    let step = await engine.startSession({ activityId: 'fire_door', players: [{ type: 'Profile', profileId: 'demo_zoe' }], startNodeId: 'assessment' });
    let serial = 0;
    const reply = async (answer: Answer) => {
      step = await engine.respond(step.sessionId, { answerRequestId: `all-wrong-${++serial}`, version: step.version, nodeId: step.node.id, answer });
    };
    await reply({ kind: 'continue' });
    for (const id of ['q1', 'q2', 'q3']) {
      expect(step.node.id).toBe(id);
      expect(step.node.type).toBe('check');
      if (step.node.type !== 'check' || step.node.interaction.type !== 'choices') throw new Error(`Missing check choices for ${id}`);
      expect(step.node.question).toEqual({ speakerId: 'ghost', text: scene(id).assessment?.question?.text });
      const correct = story.lesson!.checks!.flatMap((check) => check.questions).find((question) => question.scene === id)!.answer.branch;
      const wrong = step.node.interaction.options.find((option) => option.id !== correct)!.id;
      await reply({ kind: 'choice', choiceId: wrong });
      while ((step as Step).node.type === 'research') await reply(approvedAnswer(step));
      expect(step.node).toMatchObject({ id, type: 'check', attempt: 2, scored: false });
      await reply({ kind: 'choice', choiceId: wrong });
      expect(step.node).toMatchObject({ id: `${id}-teach`, type: 'scene', interaction: { type: 'continue', label: 'Next' }, lines: [{ speakerId: 'ghost', text: scene(id).assessment?.second_try_wrong?.text }] });
      await reply({ kind: 'continue' });
    }
    expect(step.node).toMatchObject({ id: 'result', type: 'result', correctFirstTry: 0, total: 3 });
    expect(step.node.lines.at(-1)).toEqual({ speakerId: 'ghost', text: 'You found out every answer yourself. Now you know all three steps.' });
  });

  it('keeps the approved intro, three silent research tasks, and corrected Ghost lines', () => {
    expect(scene('assessment_intro').lines).toEqual([
      { speaker: 'ghost', text: 'The witch at Witch’s Poo-tions cooks potions on real fire all day.' },
      { speaker: 'ghost', text: 'Is her shop safe? This time you check it without me.' },
    ]);
    expect(scene('assessment_intro').overlays?.[0]?.text).toBe('Three questions. Only your first try counts. Take your time.');
    for (const id of ['q1_find', 'q2_find', 'q3_find']) expect(scene(id).lines).toEqual([]);
    for (const id of ['spot_corner', 'spot_backdoor', 'spot_lights']) expect(scene(id).lines).toEqual([]);
    expect(scene('spot_table').lines?.[0]?.text).toBe('A fire hazard can start a fire, or trap us inside.');
    // Idle task reminders are a separate UI concern: practice.hint changes wrong-answer feedback.
    for (const id of ['spot_corner', 'spot_backdoor', 'spot_lights']) {
      expect(scene(id).practice?.hint).toBeUndefined();
      expect(scene(id).practice?.on_wrong).toBeUndefined();
    }
    expect(scene('q1_find').task?.text).toBe('Which rule fits the witch’s table? Tap it.');
    expect(scene('q2_find').task?.text).toBe('What do you ask her?');
    expect(scene('q3_find').task?.text).toBe('Where is the air better? Tap it.');
    expect(scene('q3_find').objects?.find((item) => item.id === 'floor')?.reveal?.text).toBe('Smoke goes up, so get low.');
    expect(scene('q2_verify').lines).toEqual([
      { speaker: 'fire', text: 'Meet outside, away from the building.' },
      { speaker: 'ghost', text: 'Now check the three places.' },
    ]);
    expect(scene('q3_verify').lines).toEqual([{ speaker: 'ghost', text: 'You saw the smoke. Now check the poster.' }]);
    expect(scene('q3_verify').objects?.find((item) => item.id === 'rsmoke')?.reveal?.text).toBe('Smoke? Get low. Keep crawling to the door.');
  });

  it('routes a wrong first Q1 answer through research, then scores only first tries', async () => {
    const engine = new LocalEngine(story, ['choices', 'hotspots', 'sequence', 'inspect']);
    let step = await engine.startSession({ activityId: 'fire_door', players: [{ type: 'Profile', profileId: 'demo_zoe' }], startNodeId: 'assessment' });
    let serial = 0;
    const reply = async (answer: Answer) => {
      step = await engine.respond(step.sessionId, { answerRequestId: `assessment-content-${++serial}`, version: step.version, nodeId: step.node.id, answer });
    };
    expect(step.node.id).toBe('assessment_intro');
    await reply({ kind: 'continue' });
    expect(step.node.id).toBe('q1');
    await reply({ kind: 'choice', choiceId: 'q1_b' });
    for (const id of ['q1_where', 'q1_find', 'q1_verify', 'q1_use']) {
      expect(step.node.id).toBe(id);
      await reply(approvedAnswer(step));
    }
    expect(step.node.id).toBe('q1');
    expect(step.node.type).toBe('check');
    if (step.node.type !== 'check') throw new Error('Q1 retry must remain a check');
    expect(step.node.attempt).toBe(2);
    expect(step.node.scored).toBe(false);
    await reply({ kind: 'choice', choiceId: 'q1_a' });
    for (const [id, choiceId] of [['q2', 'q2_a'], ['q3', 'q3_a']] as const) {
      expect(step.node.id).toBe(id);
      await reply({ kind: 'choice', choiceId });
    }
    expect(step.node.id).toBe('result');
    expect(step.node.type).toBe('result');
    const resumed = await engine.resumeSession(step.sessionId);
    expect(resumed.node.type).toBe('result');
    if (resumed.node.type !== 'result') throw new Error('Assessment must end at result');
    expect(resumed.node.correctFirstTry).toBe(2);
    expect(resumed.node.total).toBe(3);
    expect(resumed.node.lines.at(-1)).toEqual({ speakerId: 'ghost', text: 'You knew some straight away, and you found out the rest yourself.' });
  });
});
