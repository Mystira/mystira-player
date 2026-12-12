import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import fireDoor from '../../../content/manor/fire-door.story.yaml?raw';
import schemaText from '../../../schema/story-schema-2.1.json?raw';
import { StoryYamlSchema, type StoryYaml } from '../../schema/story-yaml';
import type { Step } from '../types';
import { LocalEngine } from './LocalEngine';

const feedback = {
  by_first_try_correct: {
    '0': { speaker: 'ghost', text: 'You found out every answer yourself. Now you know all three steps.' },
    '1-2': { speaker: 'ghost', text: 'You knew some straight away, and you found out the rest yourself.' },
    '3': { speaker: 'ghost', text: 'You knew all three steps on the first try.' },
  },
};

function threeChecks(): StoryYaml {
  const story = StoryYamlSchema.parse(parse(fireDoor));
  for (const question of story.lesson!.checks![0]!.questions) question.research = [];
  const result = story.scenes.find((candidate) => candidate.id === story.lesson!.result!.scene)!;
  result.result_feedback = structuredClone(feedback);
  return StoryYamlSchema.parse(story);
}

let request = 0;
async function answer(engine: LocalEngine, step: Step, choiceId: string): Promise<Step> {
  return engine.respond(step.sessionId, { answerRequestId: `result-${request++}`, version: step.version, nodeId: step.node.id,
    answer: { kind: 'choice', choiceId } });
}

async function startChecks(engine: LocalEngine, story: StoryYaml): Promise<Step> {
  let step = await engine.startSession({ activityId: story.lesson!.id, players: [], startNodeId: 'assessment' });
  if (step.node.id === 'assessment_intro') {
    step = await engine.respond(step.sessionId, { answerRequestId: `result-${request++}`, version: step.version,
      nodeId: step.node.id, answer: { kind: 'continue' } });
  }
  return step;
}

describe('selected result feedback', () => {
  it.each([0, 1, 2, 3])('emits only the approved bucket for %i first-try answers', async (firstTry) => {
    const story = threeChecks();
    const engine = new LocalEngine(story, ['choices', 'hotspots']);
    let step = await startChecks(engine, story);
    for (let i = 0; i < 3; i += 1) {
      const question = story.lesson!.checks![0]!.questions[i]!;
      const correct = question.answer.branch!;
      const wrong = story.scenes.find((scene) => scene.id === question.scene)!.branches.find((branch) => branch.id !== correct)!.id!;
      if (i < firstTry) step = await answer(engine, step, correct);
      else {
        step = await answer(engine, step, wrong);
        expect(step.node).toMatchObject({ type: 'check', attempt: 2, scored: false });
        step = await answer(engine, step, correct);
      }
    }
    expect(step.node).toMatchObject({ type: 'result', correctFirstTry: firstTry, total: 3 });
    const selected = firstTry === 0 ? feedback.by_first_try_correct['0']
      : firstTry === 3 ? feedback.by_first_try_correct['3'] : feedback.by_first_try_correct['1-2'];
    expect(step.node.lines.at(-1)).toEqual({ speakerId: selected.speaker, text: selected.text });
    expect(step.node.lines.length).toBeGreaterThan(1); // The authored base result line stays first.
    const sent = JSON.stringify(step.node);
    expect(sent).not.toContain('by_first_try_correct');
    for (const other of Object.values(feedback.by_first_try_correct)) {
      if (other.text !== selected.text) expect(sent).not.toContain(other.text);
    }
  });

  it('leaves existing result lines unchanged when the saved feedback is absent', async () => {
    const story = threeChecks();
    const result = story.scenes.find((scene) => scene.id === story.lesson!.result!.scene)!;
    delete result.result_feedback;
    const engine = new LocalEngine(story, ['choices', 'hotspots']);
    let step = await startChecks(engine, story);
    for (const question of story.lesson!.checks![0]!.questions) step = await answer(engine, step, question.answer.branch!);
    expect(step.node.lines).toHaveLength(1);
  });

  it('requires exactly three nonblank buckets and no other keys in both saved schemas', () => {
    const json = JSON.parse(schemaText);
    const rule = json.properties.scenes.items.properties.result_feedback.properties.by_first_try_correct;
    expect(rule.required).toEqual(['0', '1-2', '3']);
    expect(rule.additionalProperties).toBe(false);
    for (const key of rule.required) {
      const line = rule.properties[key];
      expect(line.required).toEqual(['speaker', 'text']);
      expect(line.additionalProperties).toBe(false);
      expect(new RegExp(line.properties.text.pattern).test('   ')).toBe(false);
    }
    const story = threeChecks();
    const result = story.scenes.find((scene) => scene.id === story.lesson!.result!.scene)!;
    const valid = structuredClone(result.result_feedback!);
    delete (result.result_feedback!.by_first_try_correct as Record<string, unknown>)['3'];
    expect(StoryYamlSchema.safeParse(story).success).toBe(false);
    result.result_feedback = structuredClone(valid);
    (result.result_feedback.by_first_try_correct as Record<string, unknown>)['other'] = { speaker: 'ghost', text: 'Wrong.' };
    expect(StoryYamlSchema.safeParse(story).success).toBe(false);
    result.result_feedback = structuredClone(valid);
    result.result_feedback.by_first_try_correct['0'].text = '   ';
    expect(StoryYamlSchema.safeParse(story).success).toBe(false);
  });
});
