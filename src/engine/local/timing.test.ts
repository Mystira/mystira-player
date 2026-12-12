import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import pumpkinGate from '../../../content/manor/pumpkin-gate.story.yaml?raw';
import { StoryYamlSchema } from '../../schema/story-yaml';
import { compileScene } from './compiler';
import { compileSceneTiming } from './timing';

type Item = { word: string; startMs: number; endMs: number };

const TEXT = 'The mummy waved hello.';
const GOOD: Item[] = [
  { word: 'The', startMs: 0, endMs: 200 },
  { word: 'mummy', startMs: 200, endMs: 600 },
  { word: 'waved', startMs: 600, endMs: 900 },
  { word: 'hello', startMs: 900, endMs: 1300 },
];
const base = { hasAuthoredLines: false, audioUrl: '/line.mp3', lineText: TEXT };

describe('compileSceneTiming examples', () => {
  it('prefers narration_timestamps when both lists are present and equal', () => {
    const narration = GOOD.map((item) => ({ ...item }));
    const result = compileSceneTiming({ ...base, narrationTimestamps: narration, mediaTimestamps: GOOD });
    expect(result).toEqual(GOOD);
  });

  it('drops wordTimings when both lists are present and different', () => {
    const other = GOOD.map((item, index) => (index === 3 ? { ...item, endMs: 1400 } : item));
    expect(compileSceneTiming({ ...base, narrationTimestamps: GOOD, mediaTimestamps: other })).toBeUndefined();
  });

  it('uses media.timestamps when it is the only list', () => {
    expect(compileSceneTiming({ ...base, mediaTimestamps: GOOD })).toEqual(GOOD);
  });

  it('gives no wordTimings when the scene has authored lines', () => {
    expect(compileSceneTiming({ ...base, hasAuthoredLines: true, narrationTimestamps: GOOD, mediaTimestamps: GOOD })).toBeUndefined();
  });

  it('drops wordTimings when the words do not match the text', () => {
    const wrong = GOOD.map((item, index) => (index === 1 ? { ...item, word: 'ghost' } : item));
    expect(compileSceneTiming({ ...base, narrationTimestamps: wrong })).toBeUndefined();
  });

  it('accepts trailing punctuation in the text', () => {
    // GOOD's last word is "hello" and the text ends "hello."
    expect(compileSceneTiming({ ...base, narrationTimestamps: GOOD })).toEqual(GOOD);
  });

  it('gives no wordTimings when the text has an unresolved [c:character] placeholder', () => {
    const text = 'The [c:mummy] waved hello.';
    expect(compileSceneTiming({ ...base, lineText: text, narrationTimestamps: GOOD })).toBeUndefined();
  });

  it('gives no wordTimings when there is no media.audio', () => {
    expect(compileSceneTiming({ ...base, audioUrl: null, narrationTimestamps: GOOD })).toBeUndefined();
  });

  it('treats an empty list as missing', () => {
    expect(compileSceneTiming({ ...base, narrationTimestamps: [], mediaTimestamps: GOOD })).toEqual(GOOD);
    expect(compileSceneTiming({ ...base, narrationTimestamps: GOOD, mediaTimestamps: [] })).toEqual(GOOD);
    expect(compileSceneTiming({ ...base, narrationTimestamps: [], mediaTimestamps: [] })).toBeUndefined();
  });
});

describe('compileScene timing wiring', () => {
  const story = StoryYamlSchema.parse(parse(pumpkinGate));
  const source = story.scenes.find((candidate) => candidate.type === 'narrative' && candidate.branches.length === 0)!;
  const words = source.description.split(/\s+/).filter(Boolean);
  const timings = words.map((word, index) => ({ word: word.replace(/[^\p{L}\p{N}]/gu, ''), startMs: index * 100, endMs: index * 100 + 90 }));
  const scene = { ...source, interaction: undefined, branches: [], lines: undefined, media: { ...source.media, audio: '/line.mp3' }, narration_timestamps: timings };

  it('sets wordTimings only on the narrator line', () => {
    // Absent `lines` gives a Narrator line only under the local demo's unresolved demo narration (S8).
    const node = compileScene(scene, story, [], undefined, undefined, undefined, 'demo-narration');
    expect(node.lines).toHaveLength(1);
    expect(node.lines[0]).toMatchObject({ speakerId: 'narrator', audioUrl: '/line.mp3', wordTimings: timings });
  });

  it('adds no wordTimings to authored lines and keeps answers out of the node', () => {
    const authored = { ...scene, lines: [{ speaker: 'narrator', text: source.description, audio: '/a.mp3' }] };
    const node = compileScene(authored as unknown as typeof scene, story);
    expect(node.lines.every((line) => line.wordTimings === undefined)).toBe(true);
    expect(JSON.stringify(compileScene(scene, story))).not.toContain('"answer"');
  });
});

// Generators: short lowercase words, valid and deliberately broken timing lists.
const wordArb = fc.stringMatching(/^[a-z]{1,6}$/);
const wordsArb = fc.array(wordArb, { minLength: 1, maxLength: 6 });
const punctuationArb = fc.constantFrom('', '.', '!', '?', ',');
const gapsArb = (length: number) => fc.array(fc.tuple(fc.integer({ min: 0, max: 50 }), fc.integer({ min: 1, max: 200 })), { minLength: length, maxLength: length });

const validItems = (words: string[], gaps: [number, number][]): Item[] => {
  let clock = 0;
  return words.map((word, index) => {
    const [gap, length] = gaps[index]!;
    const startMs = clock + gap;
    clock = startMs + length;
    return { word, startMs, endMs: clock };
  });
};

const scenario = wordsArb.chain((words) => fc.record({
  words: fc.constant(words),
  punctuation: punctuationArb,
  gaps: gapsArb(words.length),
  mutation: fc.constantFrom('none', 'none', 'word', 'backwards', 'emptyRange'),
  at: fc.integer({ min: 0, max: words.length - 1 }),
  extraWord: wordArb,
}));

type Scenario = typeof scenario extends fc.Arbitrary<infer T> ? T : never;

const build = (s: Scenario) => {
  const text = `${s.words.join(' ')}${s.punctuation}`;
  const items = validItems(s.words, s.gaps);
  const target = items[s.at]!;
  if (s.mutation === 'word') target.word = `${s.extraWord}zz9`;
  if (s.mutation === 'backwards' && s.at > 0) target.startMs = items[s.at - 1]!.endMs - 1;
  if (s.mutation === 'emptyRange') target.endMs = target.startMs;
  return { text, items };
};

const inOrderInText = (text: string, items: readonly Item[]) => {
  let cursor = 0;
  for (const item of items) {
    const found = text.slice(cursor).search(new RegExp(`(?<![\\p{L}\\p{N}])${item.word}(?![\\p{L}\\p{N}])`, 'u'));
    if (found < 0) return false;
    cursor += found + item.word.length;
  }
  return true;
};

describe('compileSceneTiming properties', () => {
  // Property 1: Compiled timing matches displayed text or is absent. Validates: Requirements 1.5, 1.6, 1.7
  it('Property 1: output is absent or matches the text as whole words, in order, with increasing times', () => {
    let present = 0;
    let absent = 0;
    fc.assert(fc.property(scenario, (s) => {
      const { text, items } = build(s);
      const result = compileSceneTiming({ ...base, lineText: text, narrationTimestamps: items });
      if (!result) { absent += 1; return; }
      present += 1;
      expect(result).toHaveLength(items.length);
      expect(inOrderInText(text, result)).toBe(true);
      result.forEach((item, index) => {
        expect(item.endMs).toBeGreaterThan(item.startMs);
        if (index > 0) expect(item.startMs).toBeGreaterThanOrEqual(result[index - 1]!.endMs);
      });
    }));
    expect(present).toBeGreaterThan(0);
    expect(absent).toBeGreaterThan(0);
  });

  // Property 2: Source preference and conflict. Validates: Requirements 1.1, 1.2, 1.3
  it('Property 2: equal lists use that list when valid, differing lists give none, one list is used when valid', () => {
    fc.assert(fc.property(scenario, fc.constantFrom('both-equal', 'both-different', 'narration', 'media'), (s, shape) => {
      const { text, items } = build(s);
      const valid = compileSceneTiming({ ...base, lineText: text, narrationTimestamps: items }) !== undefined;
      const differing = items.map((item, index) => (index === 0 ? { ...item, endMs: item.endMs + 1 } : item));
      const input = {
        'both-equal': { narrationTimestamps: items, mediaTimestamps: items.map((item) => ({ ...item })) },
        'both-different': { narrationTimestamps: items, mediaTimestamps: differing },
        narration: { narrationTimestamps: items },
        media: { mediaTimestamps: items },
      }[shape];
      const result = compileSceneTiming({ ...base, lineText: text, ...input });
      if (shape === 'both-different') expect(result).toBeUndefined();
      else if (valid) expect(result).toEqual(items);
      else expect(result).toBeUndefined();
    }));
  });

  // Property 3: Authored lines receive no scene timing. Validates: Requirements 1.4
  it('Property 3: a scene with authored lines never gets wordTimings', () => {
    fc.assert(fc.property(scenario, fc.boolean(), fc.boolean(), (s, useNarration, useMedia) => {
      const { text, items } = build(s);
      const result = compileSceneTiming({
        ...base, hasAuthoredLines: true, lineText: text,
        narrationTimestamps: useNarration ? items : undefined, mediaTimestamps: useMedia ? items : undefined,
      });
      expect(result).toBeUndefined();
    }));
  });
});
