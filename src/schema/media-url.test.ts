import { describe, expect, it } from 'vitest';
import { HubSchema } from './hub';
import { InteractionSchema } from './interactions';
import { MediaUrlSchema } from './media-url';
import { NodeSchema } from './node';
import { checkStep } from './step';

const node = () => ({
  type: 'scene', id: 'scene', media: {
    imageUrl: '/plate.webp',
    video: { url: '/clip.mp4', posterUrl: '/poster.webp', onEnd: 'stop', skippable: false },
    layers: [{ id: 'layer', imageUrl: '/layer.webp', alt: 'A layer', left: 0, bottom: 0, width: 50 }],
  },
  characters: [{ id: 'cast', imageUrl: '/cast.webp', alt: 'A character', position: 'left' }],
  speakers: [{ id: 'ghost', name: 'Ghost', avatarUrl: '/ghost.webp', colour: '#ffffff' }],
  lines: [{ speakerId: 'ghost', text: 'Hello', audioUrl: '/line.mp3' }],
  task: { text: 'Look', audioUrl: '/task.mp3' },
  overlays: [{ id: 'label', text: 'Look', anchor: { x: 0, y: 0 }, align: 'start', style: 'label', narration: { text: 'Look', audioUrl: '/overlay.mp3' } }],
  feedback: { outcome: 'correct', lines: [{ speakerId: 'ghost', text: 'Yes', audioUrl: '/feedback.mp3' }] },
  interaction: { type: 'continue' },
});

function atPath(source: object, path: readonly (string | number)[], value: string): object {
  const copy = structuredClone(source) as Record<string | number, unknown>;
  let parent = copy;
  for (const part of path.slice(0, -1)) parent = parent[part] as Record<string | number, unknown>;
  parent[path[path.length - 1]!] = value;
  return copy;
}

describe('Player media URL boundary', () => {
  it.each(['/plate.webp', './plate.webp', '../plate.webp', 'assets/plate.webp', 'https://media.example/plate.webp?version=1'])(
    'accepts an HTTPS or page-relative URL: %s', (url) => expect(MediaUrlSchema.safeParse(url).success).toBe(true),
  );

  it.each(['', 'http://media.example/plate.webp', 'data:image/png;base64,AA==', 'blob:https://media.example/id',
    'javascript:alert(1)', 'file:///plate.webp', '//media.example/plate.webp', '\\media.example\\plate.webp',
    'https:\\media.example\\plate.webp', ' https://media.example/plate.webp', 'https://user:pass@media.example/plate.webp',
    'https://media.example/plate.webp\n'])(
    'rejects an unsafe or ambiguous URL: %s', (url) => expect(MediaUrlSchema.safeParse(url).success).toBe(false),
  );

  it('rejects unsafe URLs in every scene media carrier, including poster and feedback', () => {
    const valid = node();
    expect(NodeSchema.safeParse(valid).success).toBe(true);
    const paths: (string | number)[][] = [
      ['media', 'imageUrl'], ['media', 'video', 'url'], ['media', 'video', 'posterUrl'],
      ['media', 'layers', 0, 'imageUrl'], ['characters', 0, 'imageUrl'], ['speakers', 0, 'avatarUrl'],
      ['lines', 0, 'audioUrl'], ['task', 'audioUrl'], ['overlays', 0, 'narration', 'audioUrl'],
      ['feedback', 'lines', 0, 'audioUrl'],
    ];
    for (const path of paths) {
      const parsed = NodeSchema.safeParse(atPath(valid, path, 'blob:https://media.example/id'));
      expect(parsed.success, path.join('.')).toBe(false);
    }
  });

  it('applies the same rule to every staged shot media field (F3 gate for stage.shots@1)', () => {
    const { video: _video, ...media } = node().media;
    const staged = {
      ...node(), media: { ...media, shots: [
        { id: 'one', imageUrl: '/shot-one.webp', alt: 'Shot one',
          layers: [{ id: 'mist', imageUrl: '/mist.webp', alt: 'Mist', left: 0, bottom: 0, width: 50 }],
          characters: [{ id: 'cast', imageUrl: '/cast-one.webp', alt: 'A character', position: 'left' }],
          overlays: [{ id: 'note', text: 'Look', anchor: { x: 0, y: 0 }, align: 'start', style: 'label', narration: { text: 'Look', audioUrl: '/note.mp3' } }] },
        { id: 'two', imageUrl: 'https://media.example/shot-two.webp', alt: 'Shot two' },
      ] },
    };
    expect(NodeSchema.safeParse(staged).success).toBe(true);
    const paths: (string | number)[][] = [
      ['media', 'shots', 0, 'imageUrl'], ['media', 'shots', 1, 'imageUrl'],
      ['media', 'shots', 0, 'layers', 0, 'imageUrl'], ['media', 'shots', 0, 'characters', 0, 'imageUrl'],
      ['media', 'shots', 0, 'overlays', 0, 'narration', 'audioUrl'],
    ];
    for (const path of paths) {
      for (const bad of ['data:image/png;base64,AA==', 'blob:https://media.example/id', 'http://media.example/x.webp', '//media.example/x.webp']) {
        expect(NodeSchema.safeParse(atPath(staged, path, bad)).success, `${path.join('.')} = ${bad}`).toBe(false);
      }
    }
  });

  it('rejects unsafe interaction images and nested feedback clips', () => {
    const choices = { type: 'choices', options: [{ id: 'a', label: 'A', imageUrl: '/a.webp' }, { id: 'b', label: 'B' }],
      local: { correctId: 'a', feedback: { hint: { text: 'Look', audioUrl: '/hint.mp3' } },
        outcomes: { a: { onCorrect: { image: { imageUrl: '/correct.webp', alt: 'Correct' }, line: { text: 'Yes', audioUrl: '/yes.mp3' } } } } } };
    const hotspots = { type: 'hotspots', spots: [
      { id: 'a', label: 'A', region: { shape: 'rect', x: 0, y: 0, w: 0.2, h: 0.2 }, reveal: { text: 'A', imageUrl: '/reveal.webp' } },
      { id: 'b', label: 'B', region: { shape: 'rect', x: 0.5, y: 0.5, w: 0.2, h: 0.2 } },
    ] };
    const sequence = { type: 'sequence', items: [
      { id: 'a', label: 'A', imageUrl: '/a.webp', alt: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' },
    ] };
    const inspect = { type: 'inspect', document: { kind: 'page', title: 'Page', parts: [
      { id: 'a', role: 'image', text: 'A', imageUrl: '/a.webp', alt: 'A' },
      { id: 'b', role: 'text', text: 'B' }, { id: 'c', role: 'text', text: 'C' },
    ] } };
    const cases: [object, (string | number)[]][] = [
      [choices, ['options', 0, 'imageUrl']], [choices, ['local', 'feedback', 'hint', 'audioUrl']],
      [choices, ['local', 'outcomes', 'a', 'onCorrect', 'image', 'imageUrl']],
      [choices, ['local', 'outcomes', 'a', 'onCorrect', 'line', 'audioUrl']],
      [hotspots, ['spots', 0, 'reveal', 'imageUrl']], [sequence, ['items', 0, 'imageUrl']],
      [inspect, ['document', 'parts', 0, 'imageUrl']],
    ];
    for (const [interaction, path] of cases) {
      expect(InteractionSchema.safeParse(interaction).success, path.join('.')).toBe(true);
      expect(InteractionSchema.safeParse(atPath(interaction, path, 'data:image/png;base64,AA==')).success, path.join('.')).toBe(false);
    }
  });

  it('rejects unsafe result icons, Step avatars, prefetch and hub art', () => {
    const result = { ...node(), type: 'result', correctFirstTry: 1, total: 1, key: { label: 'Key', iconUrl: '/key.svg' } };
    expect(NodeSchema.safeParse(result).success).toBe(true);
    expect(NodeSchema.safeParse(atPath(result, ['key', 'iconUrl'], 'file:///key.svg')).success).toBe(false);

    const step = { sessionId: 'session', version: 'v1', ageGroupId: '6-9',
      players: [{ playerId: 'child', type: 'Profile', displayName: 'Child', avatarUrl: '/child.webp' }],
      node: node(), prefetch: ['/next.webp'], presentation: { requires: ['feedback.lines@1'] } };
    expect(checkStep(step).ok).toBe(true);
    expect(checkStep(atPath(step, ['players', 0, 'avatarUrl'], '//elsewhere.example/child.webp')).ok).toBe(false);
    expect(checkStep(atPath(step, ['prefetch', 0], 'javascript:alert(1)')).ok).toBe(false);

    const hub = { background: { imageUrl: '/home.webp', alt: 'Home' }, doors: [],
      keys: [{ activityId: 'lesson', label: 'Lesson', iconUrl: '/key.svg' }] };
    expect(HubSchema.safeParse(hub).success).toBe(true);
    expect(HubSchema.safeParse(atPath(hub, ['background', 'imageUrl'], 'data:image/png;base64,AA==')).success).toBe(false);
    expect(HubSchema.safeParse(atPath(hub, ['keys', 0, 'iconUrl'], 'blob:https://player.invalid/id')).success).toBe(false);
  });
});
