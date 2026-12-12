import { describe, expect, it } from 'vitest';
import { layoutHotspots } from './hotspotLayout';

const rect = (id: string, x: number, y: number, w: number, h: number) => ({ id, region: { shape: 'rect' as const, x, y, w, h } });
const px = (placed: { left: number; top: number; width: number; height: number }, W: number, H: number) =>
  ({ left: placed.left * W, top: placed.top * H, width: placed.width * W, height: placed.height * H });

// The Fire Door's back-door and party-table targets, as authored in content/manor/fire-door.story.yaml.
const brolly = rect('brolly', 0.855, 0.56, 0.05, 0.075);
const sofa = rect('sofa', 0.796, 0.638, 0.2, 0.234);
const coats = rect('coats', 0.83, 0.3, 0.09, 0.255);
const sweets = rect('sweets', 0.25, 0.645, 0.048, 0.075);
const cookies = rect('cookies', 0.299, 0.68, 0.053, 0.05);

describe('layoutHotspots', () => {
  it('grows a small target to the minimum around its authored centre', () => {
    const [placed] = layoutHotspots([rect('a', 0.5, 0.5, 0.01, 0.01)], { width: 1000, height: 500 }, 48)!;
    const box = px(placed!, 1000, 500);
    expect(box.width).toBeCloseTo(48);
    expect(box.height).toBeCloseTo(48);
    expect(box.left + box.width / 2).toBeCloseTo(505);
    expect(box.top + box.height / 2).toBeCloseTo(252.5);
  });

  it.each([[64], [48], [44]])('keeps the %i px age minimum', (minTarget) => {
    const [placed] = layoutHotspots([rect('a', 0.4, 0.4, 0.01, 0.01)], { width: 900, height: 500 }, minTarget)!;
    const box = px(placed!, 900, 500);
    expect(box.width).toBeCloseTo(minTarget);
    expect(box.height).toBeCloseTo(minTarget);
  });

  it('never shrinks a target that is already larger than the minimum', () => {
    const [placed] = layoutHotspots([rect('a', 0.1, 0.1, 0.3, 0.4)], { width: 1000, height: 500 }, 48)!;
    expect(placed).toMatchObject({ left: 0.1, top: 0.1, width: 0.3, height: 0.4 });
  });

  it('shifts a grown target back inside the stage without shrinking it', () => {
    const [placed] = layoutHotspots([rect('a', 0.995, 0, 0.005, 0.01)], { width: 1000, height: 500 }, 48)!;
    const box = px(placed!, 1000, 500);
    expect(box.width).toBeCloseTo(48);
    expect(box.left + box.width).toBeCloseTo(1000);
    expect(box.top).toBeCloseTo(0);
  });

  it('allows targets whose edges touch', () => {
    expect(layoutHotspots([rect('a', 0, 0, 0.5, 0.5), rect('b', 0.5, 0, 0.5, 0.5)], { width: 200, height: 200 }, 48)).toHaveLength(2);
  });

  it('treats authored boxes that meet exactly as touching, despite floating-point error', () => {
    // 0.3 + 0.265 is 0.5650000000000001 in floating point.
    expect(layoutHotspots([rect('coats', 0.83, 0.3, 0.09, 0.265), rect('brolly', 0.853, 0.565, 0.047, 0.085)], { width: 1315, height: 734 }, 48)).toHaveLength(2);
  });

  it('gives up when grown targets would share any area', () => {
    expect(layoutHotspots([rect('a', 0.5, 0.5, 0.01, 0.01), rect('b', 0.52, 0.5, 0.01, 0.01)], { width: 1000, height: 500 }, 48)).toBeUndefined();
  });

  it('gives up when a target cannot fit on the stage at all', () => {
    expect(layoutHotspots([rect('a', 0.4, 0.4, 0.1, 0.1)], { width: 60, height: 40 }, 48)).toBeUndefined();
  });

  it('treats an unmeasured stage as not laid out', () => {
    expect(layoutHotspots([sofa], { width: 0, height: 0 }, 48)).toBeUndefined();
  });

  it('cannot place the umbrella stand clear of the sofa on the live 877 x 489 stage, so the scene uses the list', () => {
    expect(layoutHotspots([coats, brolly, sofa], { width: 877, height: 489 }, 48)).toBeUndefined();
    expect(layoutHotspots([sweets, cookies], { width: 877, height: 489 }, 48)).toBeUndefined();
  });

  it('places the back-door and table targets clear of each other on a 1315 x 734 stage', () => {
    const W = 1315, H = 734;
    const door = layoutHotspots([coats, brolly, sofa], { width: W, height: H }, 48)!;
    const umbrella = px(door.find((item) => item.id === 'brolly')!, W, H);
    const couch = px(door.find((item) => item.id === 'sofa')!, W, H);
    expect(umbrella.top + umbrella.height).toBeLessThanOrEqual(couch.top);
    expect(umbrella.height).toBeGreaterThanOrEqual(48);
    const table = layoutHotspots([sweets, cookies], { width: W, height: H }, 48)!;
    const bowl = px(table[0]!, W, H), plate = px(table[1]!, W, H);
    expect(bowl.left + bowl.width).toBeLessThanOrEqual(plate.left);
    expect(plate.width).toBeGreaterThanOrEqual(48);
  });
});
