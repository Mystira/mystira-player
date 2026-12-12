import { describe, expect, it } from 'vitest';
import fixture from './fixtures/feedback-steps.v1.proposed.json';
import { checkStep, isWithinPlayerPayloadLimits, PLAYER_CAPABILITIES } from './step';

// The agreed Host Step fixture: a byte copy of `.kiro/specs/staged-scenes/fixtures/feedback-steps.v1.proposed.json`
// at #71 head 25687c8 (SHA-256 8369AE39…).
type FixtureStep = { case: string; step: Record<string, unknown> & { node: Record<string, unknown> } };
const steps = fixture.steps as unknown as FixtureStep[];
const byCase = (prefix: string) => structuredClone(steps.find((item) => item.case.startsWith(prefix))!.step);

describe('checkStep with the agreed Host fixture', () => {
  it.each(steps.map((item) => [item.case, item.step] as const))('accepts %s and keeps only presentation state', (_name, step) => {
    const checked = checkStep(step);
    expect(checked).toMatchObject({ ok: true });
    const text = JSON.stringify(checked.ok ? checked.step : {});
    for (const key of ['"local"', '"reveal"', 'answerKey', 'branchTargets', 'scoreBuckets', 'delivery_version', 'delivery_directives']) expect(text).not.toContain(key);
  });

  it('keeps the feedback and speaker fields it accepted, rather than dropping them', () => {
    const checked = checkStep(byCase('practice: wrong try'));
    expect(checked.ok && checked.step.node.feedback).toEqual({ outcome: 'wrong', answerId: 'jar', lines: [{ speakerId: 'ghost', text: 'A jar is safe.' }, { speakerId: 'caller', text: 'Look near the heat.' }] });
    expect(checked.ok && checked.step.node.task?.speakerId).toBe('ghost');
  });
});

describe('checkStep rejects instead of discarding', () => {
  it('accepts a bounded Step and rejects oversized strings before unknown node fields can be discarded', () => {
    const bounded = byCase('practice: first');
    bounded.node.ignored = 'x'.repeat(65_536);
    expect(checkStep(bounded)).toMatchObject({ ok: true });

    bounded.node.ignored = 'x'.repeat(65_537);
    expect(checkStep(bounded)).toMatchObject({ ok: false, reason: 'invalid', message: 'Step exceeds Player payload limits.' });
  });

  it('rejects oversized arrays before schema parsing', () => {
    const oversized = byCase('practice: first');
    oversized.node.ignored = Array.from({ length: 4_097 }, () => null);
    expect(checkStep(oversized)).toMatchObject({ ok: false, reason: 'invalid', message: 'Step exceeds Player payload limits.' });
  });

  it('bounds total UTF-8 bytes and traversed values, including otherwise discarded fields', () => {
    const multibyte = 'あ'.repeat(65_536);
    expect(isWithinPlayerPayloadLimits(Array(10).fill(multibyte))).toBe(true);
    expect(isWithinPlayerPayloadLimits(Array(11).fill(multibyte))).toBe(false);

    const values = (groups: number) => Array.from({ length: groups }, () => Array(4_096).fill(null));
    expect(isWithinPlayerPayloadLimits(values(4))).toBe(true);
    expect(isWithinPlayerPayloadLimits(values(5))).toBe(false);
  });

  it('accepts depth 64 and rejects depth 65', () => {
    const nested = (depth: number) => {
      let value: unknown = null;
      for (let index = 0; index < depth; index += 1) value = [value];
      return value;
    };
    expect(isWithinPlayerPayloadLimits(nested(64))).toBe(true);
    expect(isWithinPlayerPayloadLimits(nested(65))).toBe(false);
  });

  it('rejects cycles while allowing shared acyclic references', () => {
    const shared = { text: 'safe' };
    const bounded = byCase('practice: first');
    bounded.node.ignored = { first: shared, second: shared };
    expect(checkStep(bounded)).toMatchObject({ ok: true });

    const cyclic = byCase('practice: first');
    cyclic.node.ignored = cyclic;
    expect(checkStep(cyclic)).toMatchObject({ ok: false, reason: 'invalid', message: 'Step exceeds Player payload limits.' });
  });

  it('rejects hidden, accessor and symbol properties on Host data', () => {
    const hidden = byCase('practice: first');
    Object.defineProperty(hidden.node, 'ignored', { value: 'hidden', enumerable: false });
    expect(checkStep(hidden)).toMatchObject({ ok: false, reason: 'invalid' });

    const accessor = byCase('practice: first');
    Object.defineProperty(accessor.node, 'ignored', { enumerable: true, get: () => { throw new Error('host getter'); } });
    expect(checkStep(accessor)).toMatchObject({ ok: false, reason: 'invalid' });

    const symbol = byCase('practice: first');
    Object.defineProperty(symbol.node, Symbol('ignored'), { value: 'hidden', enumerable: true });
    expect(checkStep(symbol)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('reports an unknown required capability as unsupported, by name', () => {
    const step = byCase('practice: first');
    step.presentation = { requires: ['speakers.bound@1', 'stage.clock@1', 'stage.motion@1'] };
    expect(checkStep(step)).toMatchObject({ ok: false, reason: 'unsupported', sceneId: 'hazard', missing: ['stage.clock@1', 'stage.motion@1'] });
  });

  it('reports feedback as unsupported to a Player without feedback.lines@1', () => {
    const supported = PLAYER_CAPABILITIES.filter((name) => name !== 'feedback.lines@1');
    expect(checkStep(byCase('practice: wrong try'), supported)).toMatchObject({ ok: false, reason: 'unsupported', missing: ['feedback.lines@1'] });
  });

  it('rejects feedback the Step did not declare, instead of letting the schema drop it', () => {
    const step = byCase('practice: wrong try');
    step.presentation = { requires: ['speakers.bound@1'] };
    expect(checkStep(step)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('rejects a bound task speaker the Step did not declare', () => {
    const step = byCase('practice: first');
    delete step.presentation;
    expect(checkStep(step)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('rejects a speaker that is not one of the node speakers', () => {
    const step = byCase('practice: wrong try');
    (step.node.feedback as { lines: { speakerId: string }[] }).lines[1]!.speakerId = 'spider';
    expect(checkStep(step)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('rejects right-answer feedback that leaves the question open, and wrong feedback that only offers Next', () => {
    const right = byCase('practice: right try');
    right.node.interaction = { type: 'choices', options: [{ id: 'paper', label: 'The papers' }, { id: 'jar', label: 'The jar' }] };
    expect(checkStep(right)).toMatchObject({ ok: false, reason: 'invalid' });
    const wrong = byCase('practice: wrong try');
    wrong.node.interaction = { type: 'continue' };
    expect(checkStep(wrong)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('rejects wrong feedback on every interaction that takes no answer: terminal and roll as well as continue', () => {
    const terminal = byCase('practice: wrong try');
    terminal.node.type = 'terminal';
    terminal.node.interaction = { type: 'terminal' };
    expect(checkStep(terminal)).toMatchObject({ ok: false, reason: 'invalid' });
    const roll = byCase('practice: wrong try');
    roll.node.interaction = { type: 'roll', state: 'ready' };
    expect(checkStep(roll)).toMatchObject({ ok: false, reason: 'invalid' });
    const sequence = byCase('practice: wrong try');
    sequence.node.interaction = { type: 'sequence', items: [{ id: 'a', label: 'First' }, { id: 'b', label: 'Second' }, { id: 'c', label: 'Third' }] };
    expect(checkStep(sequence)).toMatchObject({ ok: true });
  });

  it('rejects feedback on a check node, which the Engine judges', () => {
    const check = byCase('check: attempt 1');
    check.node.feedback = { outcome: 'wrong', answerId: 'cup', lines: [{ speakerId: 'ghost', text: 'Not that one.' }] };
    check.presentation = { requires: ['speakers.bound@1', 'feedback.lines@1'] };
    expect(checkStep(check)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('rejects a malformed capability name and a malformed node', () => {
    const named = byCase('practice: first');
    named.presentation = { requires: ['Stage Shots'] };
    expect(checkStep(named)).toMatchObject({ ok: false, reason: 'invalid' });
    const node = byCase('result:');
    delete node.node.lines;
    expect(checkStep(node)).toMatchObject({ ok: false, reason: 'invalid', sceneId: 'result' });
  });
});

describe('checkStep with media.shots', () => {
  const shots = [{ id: 'a', imageUrl: 'https://assets.example/a.png', alt: 'A' }, { id: 'b', imageUrl: 'https://assets.example/b.png', alt: 'B' }];
  const step = (media: Record<string, unknown>, requires?: string[]) => ({
    sessionId: 's1', version: '1', ageGroupId: '6-9', players: [],
    ...(requires ? { presentation: { requires } } : {}),
    node: { type: 'scene', id: 'staged', media, characters: [], speakers: [], lines: [], overlays: [], interaction: { type: 'continue' } },
  });
  // The list every released Player build reported before staged shots (dev up to 7bc664b). Kept literal on purpose:
  // it stands for an older embedded Player, so it must not follow PLAYER_CAPABILITIES.
  const OLDER_PLAYER = ['stage.picture@1', 'stage.layers@1', 'stage.cast@1', 'stage.hotspots@1', 'audio.clips@1', 'feedback.lines@1', 'speakers.bound@1'];
  it('reports stage.shots@1', () => {
    expect(PLAYER_CAPABILITIES as readonly string[]).toContain('stage.shots@1');
  });
  it('is invalid when shots are sent without listing stage.shots@1, on any Player', () => {
    for (const supported of [undefined, OLDER_PLAYER]) {
      const checked = checkStep(step({ shots }), supported);
      expect(checked).toMatchObject({ ok: false, reason: 'invalid' });
      expect(!checked.ok && checked.message).toContain('stage.shots@1');
    }
  });
  it('is accepted by this Player when listed, with the default capability list', () => {
    const checked = checkStep(step({ shots }, ['stage.shots@1']));
    expect(checked.ok && checked.step.node.media.shots).toHaveLength(2);
  });
  it('is still unsupported on an older Player that does not report stage.shots@1', () => {
    expect(checkStep(step({ shots }, ['stage.shots@1']), OLDER_PLAYER)).toMatchObject({ ok: false, reason: 'unsupported', missing: ['stage.shots@1'] });
  });
  it('demands nothing for `shots: undefined` and for no shots', () => {
    expect(checkStep(step({ shots: undefined }))).toMatchObject({ ok: true });
    expect(checkStep(step({}))).toMatchObject({ ok: true });
  });
  it('rejects bad shot data as invalid even when listed and supported', () => {
    expect(checkStep(step({ shots: [] }, ['stage.shots@1']))).toMatchObject({ ok: false, reason: 'invalid' });
  });
});
