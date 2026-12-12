import { describe, expect, it } from 'vitest';
import { advanceByLine, holdsHotspots, reconcileShots, resolveShot, type ShotInput, type ShotState } from './shots';
import type { StepShot } from '../schema/node-base';

const shot = (id: string, fromLine?: number, extra: Partial<StepShot> = {}): StepShot => ({ id, imageUrl: `https://assets.example/${id}.png`, alt: `Picture ${id}`, ...(fromLine === undefined ? {} : { fromLine }), ...extra });
const three = [shot('a'), shot('b', 2), shot('c')];
const input = (over: Partial<ShotInput> = {}): ShotInput => ({ shots: three, sessionId: 's1', nodeId: 'n1', version: '1', hasFeedback: false, lineIndex: 0, ...over });
const state = (over: Partial<ShotState> = {}): ShotState => ({ key: JSON.stringify(['s1', 'n1']), version: '1', index: 0, armed: true, cause: 'land', ...over });

describe('reconcileShots', () => {
  it('rule 1: no shots gives undefined', () => {
    expect(reconcileShots(state(), input({ shots: undefined }))).toBeUndefined();
  });
  it('rule 2: a first visit starts on the first shot, disarmed, as a landing', () => {
    expect(reconcileShots(undefined, input())).toEqual({ key: JSON.stringify(['s1', 'n1']), version: '1', index: 0, armed: false, cause: 'land' });
  });
  it('rule 2: another node or session is a new visit', () => {
    expect(reconcileShots(state({ index: 2 }), input({ nodeId: 'n2' }))?.index).toBe(0);
    expect(reconcileShots(state({ index: 2 }), input({ sessionId: 's2' }))?.index).toBe(0);
  });
  it('rule 2: ids containing ":" cannot make two different visits share a key', () => {
    const first = reconcileShots(undefined, input({ sessionId: 'a:b', nodeId: 'c' }))!;
    const moved = reconcileShots({ ...first, index: 2 }, input({ sessionId: 'a', nodeId: 'b:c' }))!;
    expect(moved.key).not.toBe(first.key);
    expect(moved.index).toBe(0);
  });
  it('rule 2: a new visit to a node carrying Host feedback lands on the last shot', () => {
    expect(reconcileShots(undefined, input({ hasFeedback: true }))?.index).toBe(2);
  });
  it('rule 3: the same node with a new version lands on the last shot, disarmed', () => {
    expect(reconcileShots(state({ index: 0 }), input({ version: '2' }))).toEqual({ key: JSON.stringify(['s1', 'n1']), version: '2', index: 2, armed: false, cause: 'land' });
  });
  it('rule 4: Host feedback moves to the last shot as a landing and keeps armed', () => {
    expect(reconcileShots(state({ index: 0, cause: 'cut' }), input({ hasFeedback: true }))).toEqual(state({ index: 2, cause: 'land' }));
  });
  it('rule 4: returns the same reference when already on the last shot', () => {
    const last = state({ index: 2 });
    expect(reconcileShots(last, input({ hasFeedback: true }))).toBe(last);
  });
  it('rule 5: an armed state follows the line and records a cut', () => {
    expect(reconcileShots(state(), input({ lineIndex: 2 }))).toEqual(state({ index: 1, cause: 'cut', consumedLine: 2 }));
  });
  it('rule 5: a disarmed state ignores a stale line index', () => {
    const waiting = state({ armed: false });
    expect(reconcileShots(waiting, input({ lineIndex: 3 }))).toBe(waiting);
  });
  it('returns the same reference when nothing changes', () => {
    const current = state();
    expect(reconcileShots(current, input({ lineIndex: 1 }))).toBe(current);
  });
  it('never lowers the index when the line goes back', () => {
    const later = state({ index: 1, cause: 'cut' });
    expect(reconcileShots(later, input({ lineIndex: 0 }))).toBe(later);
  });
});

describe('advanceByLine', () => {
  it('stays until the next shot\'s fromLine is reached', () => {
    expect(advanceByLine(three, 0, 1)).toBe(0);
    expect(advanceByLine(three, 0, 2)).toBe(1);
  });
  it('never skips a shot: when two fromLine values are passed at once it moves one shot per call', () => {
    const shots = [shot('a'), shot('b', 1), shot('c', 2)];
    expect(advanceByLine(shots, 0, 3)).toBe(1);
    expect(advanceByLine(shots, 1, 3)).toBe(2);
    expect(advanceByLine(shots, 0, 1)).toBe(1);
  });
  it('catch-up shows each line-bound shot in order, one per line change (A, B none, C 1, D 2)', () => {
    const shots = [shot('a'), shot('b'), shot('c', 1), shot('d', 2)];
    const at = (over: Partial<ShotInput>) => input({ shots, ...over });
    // The child pressed Next picture on B at line 2; C and D are both due.
    const onB = state({ index: 1, consumedLine: 2 });
    expect(reconcileShots(onB, at({ lineIndex: 2 }))).toBe(onB);
    const onC = reconcileShots(onB, at({ lineIndex: 3 }))!;
    expect(onC).toMatchObject({ index: 2, cause: 'cut', consumedLine: 3 });
    expect(reconcileShots(onC, at({ lineIndex: 3 }))).toBe(onC);
    expect(reconcileShots(onC, at({ lineIndex: 4 }))?.index).toBe(3);
  });
  it('[A, B(none), C(2)]: reaching line 2 leaves B showing, because B blocks later line cuts', () => {
    const shots = [shot('a'), shot('b'), shot('c', 2)];
    expect(advanceByLine(shots, 0, 2)).toBe(0);
    expect(advanceByLine(shots, 1, 2)).toBe(2);
  });
  it('never goes past the last shot', () => {
    expect(advanceByLine(three, 2, 9)).toBe(2);
  });
});

describe('resolveShot', () => {
  const node = {
    media: { imageUrl: 'https://assets.example/poster.png', layers: [{ id: 'node-layer', imageUrl: 'https://assets.example/l.png', alt: 'Node layer', left: 0, bottom: 0, width: 10 }] },
    characters: [{ id: 'node-hero', imageUrl: 'https://assets.example/h.png', alt: 'Hero', position: 'left' as const }],
    overlays: [{ id: 'node-label', text: 'Label', anchor: { x: 0.5, y: 0.5 }, align: 'center' as const, style: 'label' as const }],
  };
  it('takes layers, cast and overlays from the node when the shot omits them', () => {
    const resolved = resolveShot(node, shot('a'));
    expect(resolved.layers).toBe(node.media.layers);
    expect(resolved.characters).toBe(node.characters);
    expect(resolved.overlays).toBe(node.overlays);
    expect(resolved).toMatchObject({ id: 'a', imageUrl: 'https://assets.example/a.png', alt: 'Picture a' });
  });
  it('uses the shot\'s own fields and never another shot\'s', () => {
    const own = [{ id: 'own', imageUrl: 'https://assets.example/o.png', alt: 'Own', left: 1, bottom: 1, width: 5 }];
    expect(resolveShot(node, shot('a', undefined, { layers: own })).layers).toBe(own);
    expect(resolveShot(node, shot('b')).layers).toBe(node.media.layers);
  });
  it('treats an explicit empty array as none', () => {
    const resolved = resolveShot(node, shot('a', undefined, { layers: [], characters: [], overlays: [] }));
    expect(resolved.layers).toEqual([]);
    expect(resolved.characters).toEqual([]);
    expect(resolved.overlays).toEqual([]);
  });
  it('gives no layers when neither shot nor node has any', () => {
    expect(resolveShot({ ...node, media: {} }, shot('a')).layers).toEqual([]);
  });
});

describe('holdsHotspots', () => {
  const staged = resolveShot({ media: {}, characters: [], overlays: [] }, shot('c'));
  const base = { staged, interactionType: 'hotspots', pictureReplaced: false, plateSrc: undefined as string | undefined };
  it('holds while the last picture has not loaded', () => {
    expect(holdsHotspots(base)).toBe(true);
    expect(holdsHotspots({ ...base, plateSrc: 'https://assets.example/a.png' })).toBe(true);
  });
  it('releases once the plate is this shot\'s own picture', () => {
    expect(holdsHotspots({ ...base, plateSrc: staged.imageUrl })).toBe(false);
  });
  it('does not hold when the picture was replaced, for other interactions, or with no shot', () => {
    expect(holdsHotspots({ ...base, pictureReplaced: true })).toBe(false);
    expect(holdsHotspots({ ...base, interactionType: 'choices' })).toBe(false);
    expect(holdsHotspots({ ...base, staged: undefined })).toBe(false);
  });
});
