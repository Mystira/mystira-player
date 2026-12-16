import { describe, expect, it } from 'vitest';
import { createNodeValidator, NodeSchema, validateNode } from './node';

const base = {
  id: 'check-1', title: 'A check',
  media: {}, characters: [], speakers: [], lines: [], overlays: [],
  type: 'check' as const,
  question: { text: 'Which one?' },
  interaction: { type: 'choices' as const, options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
  attempt: 1 as const, scored: true,
};

describe('node validation', () => {
  it('accepts a generic terminal scene without enabling an answer capability', () => {
    const terminal = { ...base, type: 'terminal', interaction: { type: 'terminal' }, title: 'The End' };
    expect(createNodeValidator([]).safeParse(terminal).success).toBe(true);
    expect(NodeSchema.safeParse({ ...terminal, interaction: { type: 'terminal', answer: 'hidden' } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...terminal, interaction: { type: 'continue' } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...terminal, type: 'scene' }).success).toBe(false);
  });
  it('gates legacy rolls and requires a host result only in the resolved state', () => {
    const scene = { ...base, type: 'scene', interaction: { type: 'roll', state: 'ready', target: 3 } };
    expect(createNodeValidator([]).safeParse(scene).success).toBe(false);
    expect(createNodeValidator(['roll']).safeParse(scene).success).toBe(true);
    expect(NodeSchema.safeParse({ ...scene, interaction: { type: 'roll', state: 'resolved', target: 3 } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...scene, interaction: { type: 'roll', state: 'ready', target: 3, result: { value: 4, success: true, message: 'Great!' } } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...scene, interaction: { type: 'roll', state: 'resolved', target: 3, result: { value: 2, success: false, message: 'Try the other path.' } } }).success).toBe(true);
  });
  it('rejects check nodes with local answers, reveal content, or scoring on attempt two', () => {
    expect(NodeSchema.safeParse({ ...base, interaction: { ...base.interaction, local: { correctId: 'a' } } }).success).toBe(false);
    expect(validateNode.safeParse({ ...base, interaction: { ...base.interaction, local: { correctId: 'a' } } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...base, reveal: { text: 'Answer' } }).success).toBe(false);
    expect(validateNode.safeParse({ ...base, interaction: { type: 'hotspots', spots: [
      { id: 'a', label: 'A', region: { shape: 'rect', x: 0, y: 0, w: 0.2, h: 0.2 }, reveal: { text: 'Found' } },
      { id: 'b', label: 'B', region: { shape: 'rect', x: 0.3, y: 0.3, w: 0.2, h: 0.2 } },
    ] } }).success).toBe(false);
    expect(validateNode.safeParse({ ...base, attempt: 2, scored: true }).success).toBe(false);
  });

  it('rejects duplicate character slots', () => {
    const characters = [
      { id: 'one', imageUrl: '/one.png', alt: 'One', position: 'left' },
      { id: 'two', imageUrl: '/two.png', alt: 'Two', position: 'left' },
    ];
    expect(validateNode.safeParse({ ...base, characters }).success).toBe(false);
  });

  it('rejects interactions that are not enabled for this player', () => {
    expect(createNodeValidator([]).safeParse(base).success).toBe(false);
    expect(createNodeValidator(['choices']).safeParse(base).success).toBe(true);
  });

  it('validates bounded sequence items, unique IDs, image alt text, and an exact practice permutation', () => {
    const items = ['eye', 'book', 'ear'].map((id) => ({ id, label: id }));
    const sequence = { ...base, type: 'scene', interaction: { type: 'sequence', items, local: { order: ['eye', 'book', 'ear'] } } };
    expect(createNodeValidator(['sequence']).safeParse(sequence).success).toBe(true);
    expect(NodeSchema.safeParse({ ...sequence, interaction: { ...sequence.interaction, items: [...items, { id: 'four', label: 'Four' }, { id: 'five', label: 'Five' }], local: { order: ['eye', 'book', 'ear', 'four', 'five'] } } }).success).toBe(true);
    expect(createNodeValidator([]).safeParse(sequence).success).toBe(false);
    expect(NodeSchema.safeParse({ ...sequence, interaction: { ...sequence.interaction, items: items.slice(0, 2) } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...sequence, interaction: { ...sequence.interaction, items: [...items, ...items] } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...sequence, interaction: { ...sequence.interaction, items: [items[0], items[0], items[2]] } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...sequence, interaction: { ...sequence.interaction, items: [{ ...items[0], imageUrl: '/eye.webp' }, ...items.slice(1)] } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...sequence, interaction: { ...sequence.interaction, items: [{ ...items[0], imageUrl: '/eye.webp', alt: 'A child looking' }, ...items.slice(1)] } }).success).toBe(true);
    expect(NodeSchema.safeParse({ ...sequence, interaction: { ...sequence.interaction, local: { order: ['eye', 'eye', 'ear'] } } }).success).toBe(false);
  });

  it('validates inspect part bounds, unique IDs, images, minimum marks, and practice flags', () => {
    const parts = ['sender', 'link', 'price'].map((id) => ({ id, role: 'text', text: id }));
    const inspect = { ...base, type: 'scene', interaction: { type: 'inspect', document: { kind: 'message', title: 'Example', parts }, local: { flagged: ['link'] } } };
    expect(NodeSchema.safeParse(inspect).success).toBe(true);
    expect(createNodeValidator([]).safeParse(inspect).success).toBe(false);
    expect(NodeSchema.safeParse({ ...inspect, interaction: { ...inspect.interaction, document: { ...inspect.interaction.document, parts: parts.slice(0, 2) } } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...inspect, interaction: { ...inspect.interaction, document: { ...inspect.interaction.document, parts: Array.from({ length: 9 }, (_, id) => ({ id: String(id), role: 'text', text: String(id) })) } } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...inspect, interaction: { ...inspect.interaction, document: { ...inspect.interaction.document, parts: [parts[0], parts[0], parts[2]] } } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...inspect, interaction: { ...inspect.interaction, minMarks: 4 } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...inspect, interaction: { ...inspect.interaction, minMarks: 0, local: { flagged: [] } } }).success).toBe(true);
    expect(NodeSchema.safeParse({ ...inspect, interaction: { ...inspect.interaction, local: { flagged: [] } } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...inspect, interaction: { ...inspect.interaction, local: { flagged: ['missing'] } } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...inspect, interaction: { ...inspect.interaction, document: { ...inspect.interaction.document, parts: [{ ...parts[0], imageUrl: '/x.png' }, ...parts.slice(1)] } } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...inspect, interaction: { ...inspect.interaction, document: { ...inspect.interaction.document, parts: [{ ...parts[0], imageUrl: '/x.png', alt: 'A sender' }, ...parts.slice(1)] } } }).success).toBe(true);
    expect(NodeSchema.safeParse({ ...inspect, interaction: { ...inspect.interaction, document: { ...inspect.interaction.document, parts: [{ id: 'x', role: 'unsupported', text: 'x' }, ...parts.slice(1)] } } }).success).toBe(false);
  });

  it('accepts authored pattern, keypad, and count practice without exposing answers on checks', () => {
    const scene = { ...base, type: 'scene', accessiblePrompt: 'Listen, then choose', task: { text: 'Choose' } };
    const pattern = { type: 'pattern', steps: ['a', 'b', 'c'].map((id) => ({ id, label: id })), demo: ['a', 'b', 'a'], local: { order: ['a', 'b', 'a'] } };
    const keypad = { type: 'keypad', maxLength: 3, local: { value: '123' } };
    const targets = ['one', 'two'].map((id, index) => ({ id, label: id, region: { shape: 'rect', x: index * .5, y: 0, w: .3, h: .3 } }));
    const count = { type: 'count', targets, local: { found: ['one'] } };
    for (const interaction of [pattern, keypad, count]) {
      expect(NodeSchema.safeParse({ ...scene, interaction }).success).toBe(true);
      expect(createNodeValidator([]).safeParse({ ...scene, interaction }).success).toBe(false);
      expect(NodeSchema.safeParse({ ...base, interaction }).success).toBe(false);
    }
    expect(NodeSchema.safeParse({ ...scene, interaction: { ...pattern, demo: ['a', 'missing', 'c'] } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...scene, interaction: { ...keypad, local: { value: '1234' } } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...scene, interaction: { ...count, targets: [targets[0], targets[0]] } }).success).toBe(false);
    expect(NodeSchema.safeParse({ ...scene, interaction: { ...count, targets: [{ ...targets[0], region: { shape: 'rect', x: .9, y: 0, w: .3, h: .3 } }, targets[1]] } }).success).toBe(false);
  });

  it('round trips generated continue nodes without changing their runtime shape', () => {
    for (let seed = 0; seed < 24; seed += 1) {
      const authored = {
        type: 'scene', id: `scene-${seed}`, title: `Scene ${seed}`,
        media: seed % 2 === 0 ? { imageUrl: `/scene-${seed}.webp`, alt: `Scene ${seed}` } : {},
        characters: seed % 3 === 0 ? [{ id: `character-${seed}`, imageUrl: '/character.webp', alt: 'Character', position: 'left' }] : [],
        speakers: [], lines: [{ speakerId: 'narrator', text: `Line ${seed}` }],
        overlays: [], interaction: { type: 'continue', label: seed % 2 === 0 ? 'Onward' : undefined },
        autoAdvance: seed % 4 === 0,
      };
      const first = NodeSchema.parse(authored);
      expect(NodeSchema.parse(JSON.parse(JSON.stringify(first)))).toEqual(first);
    }
  });
});

describe('media.shots', () => {
  const shot = (id: string, extra: Record<string, unknown> = {}) => ({ id, imageUrl: `https://assets.example/${id}.png`, alt: `Picture ${id}`, ...extra });
  const line = { speakerId: 'narrator' as const, text: 'A line.' };
  const scene = (shots: unknown, extra: Record<string, unknown> = {}) => ({
    type: 'scene' as const, id: 'staged', media: { shots }, characters: [], speakers: [], lines: [line, line, line], overlays: [], interaction: { type: 'continue' as const }, ...extra,
  });
  const message = (value: unknown) => { const result = NodeSchema.safeParse(value); return result.success ? 'ok' : result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '); };
  it('accepts shots with and without fromLine', () => {
    expect(NodeSchema.safeParse(scene([shot('a'), shot('b', { fromLine: 1 }), shot('c')])).success).toBe(true);
    expect(NodeSchema.safeParse(scene([shot('a', { fromLine: 0 })])).success).toBe(true);
  });
  it('keeps a node without shots exactly as before', () => {
    expect(NodeSchema.safeParse(scene(undefined)).success).toBe(true);
  });
  it('rejects an empty shot list', () => { expect(message(scene([]))).toContain('media.shots'); });
  it('rejects a shot with a missing or empty id, picture or alt', () => {
    expect(NodeSchema.safeParse(scene([{ imageUrl: 'https://assets.example/a.png', alt: 'A' }])).success).toBe(false);
    expect(NodeSchema.safeParse(scene([shot('a', { imageUrl: '' })])).success).toBe(false);
    expect(NodeSchema.safeParse(scene([shot('a', { alt: '' })])).success).toBe(false);
    expect(NodeSchema.safeParse(scene([shot('')])).success).toBe(false);
  });
  it('rejects an unknown shot key instead of dropping it', () => {
    expect(NodeSchema.safeParse(scene([shot('a', { startMs: 500 })])).success).toBe(false);
  });
  it('rejects shots on a node with a video', () => {
    expect(message(scene([shot('a')], { media: { shots: [shot('a')], video: { url: 'https://assets.example/v.mp4', onEnd: 'stop', skippable: true } } }))).toContain('must not have a video');
  });
  it('accepts shots on the story-end result node (it renders them; it is not rejected)', () => {
    const result = { ...scene([shot('a'), shot('b')]), type: 'result' as const, id: 'story-end', correctFirstTry: 1, total: 1 };
    expect(message(result)).toBe('ok');
  });
  it('rejects a duplicate layer, character or overlay id within one shot', () => {
    const layer = (id: string) => ({ id, imageUrl: `https://assets.example/${id}.png`, alt: id, left: 0, bottom: 0, width: 10 });
    const hero = (id: string, position: string) => ({ id, imageUrl: `https://assets.example/${id}.png`, alt: id, position });
    const note = (id: string) => ({ id, text: id, anchor: { x: 0.5, y: 0.5 }, align: 'center', style: 'label' });
    expect(message(scene([shot('a', { layers: [layer('x'), layer('x')] })]))).toContain('Duplicate layer id in shot a: x');
    expect(message(scene([shot('a', { characters: [hero('h', 'left'), hero('h', 'right')] })]))).toContain('Duplicate character id in shot a: h');
    expect(message(scene([shot('a', { overlays: [note('o'), note('o')] })]))).toContain('Duplicate overlay id in shot a: o');
    expect(message(scene([shot('a', { layers: [layer('x')], characters: [hero('x', 'left')], overlays: [note('x')] })]))).toBe('ok');
  });
  it('rejects a duplicate shot id', () => { expect(message(scene([shot('a'), shot('a', { fromLine: 1 })]))).toContain('Duplicate shot id: a'); });
  it('rejects more than three characters and a repeated slot in a shot', () => {
    const hero = (id: string, position: string) => ({ id, imageUrl: `https://assets.example/${id}.png`, alt: id, position });
    expect(message(scene([shot('a', { characters: [hero('1', 'left'), hero('2', 'center'), hero('3', 'right'), hero('4', 'left')] })]))).toContain('at most 3');
    expect(message(scene([shot('a', { characters: [hero('1', 'left'), hero('2', 'left')] })]))).toContain('Duplicate character slot: left');
  });
  it('rejects a first shot that starts after line 0', () => { expect(message(scene([shot('a', { fromLine: 1 }), shot('b')]))).toContain('first shot'); });
  it('rejects a later fromLine that does not rise, or that is not below the line count', () => {
    expect(message(scene([shot('a'), shot('b', { fromLine: 2 }), shot('c', { fromLine: 2 })]))).toContain('greater than every earlier shot');
    expect(message(scene([shot('a'), shot('b', { fromLine: 1 }), shot('c', { fromLine: 1 })]))).toContain('greater than every earlier shot');
    expect(message(scene([shot('a'), shot('b', { fromLine: 3 })]))).toContain('below the number of lines');
    expect(message(scene([shot('a'), shot('b', { fromLine: 1 })], { lines: [] }))).toContain('below the number of lines');
  });
  it('allows fromLine 0 on the first shot with no lines', () => {
    expect(NodeSchema.safeParse(scene([shot('a', { fromLine: 0 })], { lines: [] })).success).toBe(true);
  });
});
