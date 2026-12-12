import { describe, expect, it } from 'vitest';
import { RegionSchema, regionInsidePicture } from './node-base';
import { createNodeValidator } from './node';
import { checkStep } from './step';
import { HubSchema } from './hub';
// Staged-scenes requirement 8.5: a tap region with no size, or reaching outside the picture, is invalid, and the Player
// rejects it rather than clip or move it. One rule (regionInsidePicture) applies to every place a region enters the
// Player: hotspot spots and count targets in Host Steps and LocalEngine nodes, and hub doors. Synthetic regions.

const rect = (x: number, y: number, w: number, h: number) => ({ shape: 'rect' as const, x, y, w, h });
const circle = (x: number, y: number, r: number) => ({ shape: 'circle' as const, x, y, r });

const valid = [
  ['a rectangle inside the picture', rect(0.1, 0.2, 0.3, 0.4)],
  ['a rectangle covering the whole picture', rect(0, 0, 1, 1)],
  ['a rectangle touching the right and bottom edges', rect(0.7, 0.9, 0.3, 0.1)],
  ['a circle inside the picture', circle(0.5, 0.5, 0.2)],
  ['a circle touching every edge', circle(0.5, 0.5, 0.5)],
] as const;
const invalid = [
  ['a zero-size rectangle', rect(0.2, 0.2, 0, 0.1)],
  ['a rectangle overflowing the right edge', rect(0.95, 0.2, 0.1, 0.1)],
  ['a zero-size circle', circle(0.5, 0.5, 0)],
  ['a circle overflowing the left edge', circle(0.1, 0.5, 0.2)],
] as const;
const more = [
  ['a rectangle with zero height', rect(0.2, 0.2, 0.1, 0)],
  ['a rectangle overflowing the bottom edge', rect(0.2, 0.95, 0.1, 0.1)],
  ['a circle overflowing the top edge', circle(0.5, 0.1, 0.2)],
  ['a circle overflowing the right edge', circle(0.9, 0.5, 0.2)],
  ['a non-finite size', rect(0.2, 0.2, Number.POSITIVE_INFINITY, 0.1)],
] as const;

describe('the region rule', () => {
  it.each(valid)('accepts %s', (_name, region) => {
    expect(regionInsidePicture(region)).toBe(true);
    expect(RegionSchema.safeParse(region).success).toBe(true);
  });
  it.each([...invalid, ...more])('rejects %s', (_name, region) => {
    expect(RegionSchema.safeParse(region).success).toBe(false);
  });
});

const other = rect(0.1, 0.6, 0.3, 0.2);
const hotspotNode = (region: unknown) => ({
  type: 'scene', id: 'hall', title: 'The hall', media: { imageUrl: '/hall.webp', alt: 'A hall' }, characters: [], speakers: [], lines: [], overlays: [],
  interaction: { type: 'hotspots', spots: [{ id: 'lamp', label: 'The lamp', region }, { id: 'rug', label: 'The rug', region: other }] },
});
const countNode = (region: unknown) => ({
  type: 'scene', id: 'shelf', title: 'The shelf', media: { imageUrl: '/shelf.webp', alt: 'A shelf' }, characters: [], speakers: [], lines: [], overlays: [],
  interaction: { type: 'count', targets: [{ id: 'jar', label: 'A jar', region }, { id: 'box', label: 'A box', region: other }] },
});
const hostStep = (node: unknown) => ({ sessionId: 's', version: 'v1', ageGroupId: '6-9', players: [], node });

describe.each([
  ['a hotspot spot', hotspotNode, 'hotspots'],
  ['a count target', countNode, 'count'],
] as const)('%s', (_name, build, type) => {
  const local = createNodeValidator([type]);
  it('is accepted inside the picture, by a Host Step and by LocalEngine node validation', () => {
    expect(checkStep(hostStep(build(rect(0.6, 0.1, 0.2, 0.3))))).toMatchObject({ ok: true });
    expect(local.safeParse(build(circle(0.7, 0.3, 0.1))).success).toBe(true);
  });
  it.each(invalid)('with %s makes a Host Step invalid (requirement 1.5)', (_label, region) => {
    expect(checkStep(hostStep(build(region)))).toMatchObject({ ok: false, reason: 'invalid' });
  });
  it.each(invalid)('with %s fails LocalEngine node validation', (_label, region) => {
    expect(local.safeParse(build(region)).success).toBe(false);
  });
});

describe('a hub door', () => {
  const hub = (region: unknown) => ({ background: { imageUrl: '/hall.webp', alt: 'The front hall' }, doors: [{ activityId: 'fire-door', label: 'The Fire Door', region }] });
  it.each(valid)('is accepted as %s', (_label, region) => {
    expect(HubSchema.safeParse(hub(region)).success).toBe(true);
  });
  it.each(invalid)('is rejected as %s', (_label, region) => {
    expect(HubSchema.safeParse(hub(region)).success).toBe(false);
  });
});
