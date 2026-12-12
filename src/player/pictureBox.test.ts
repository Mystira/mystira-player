import { describe, expect, it } from 'vitest';
import { pictureBox } from './pictureBox';
// Where a letterboxed (object-fit: contain, centred) plate is painted inside the stage. Synthetic sizes.

const close = (actual: Record<string, number>, expected: Record<string, number>) => {
  for (const key of Object.keys(expected)) expect(actual[key], key).toBeCloseTo(expected[key]!, 6);
};

describe('pictureBox', () => {
  it('fills the stage when the plate has the stage\'s proportions', () => {
    close(pictureBox({ width: 960, height: 540 }, { width: 1920, height: 1080 }), { left: 0, top: 0, width: 960, height: 540 });
  });
  it('adds bars top and bottom for a wider plate', () => {
    // 21:9 in a 16:9 stage: full width, height 960 * 9 / 21.
    close(pictureBox({ width: 960, height: 540 }, { width: 2100, height: 900 }), { left: 0, top: (540 - 960 * 9 / 21) / 2, width: 960, height: 960 * 9 / 21 });
  });
  it('adds bars left and right for a narrower plate', () => {
    // 4:3 in a 16:9 stage: full height, width 540 * 4 / 3.
    close(pictureBox({ width: 960, height: 540 }, { width: 1200, height: 900 }), { left: (960 - 720) / 2, top: 0, width: 720, height: 540 });
  });
  it('handles the embedded element\'s bordered stage, whose inner box is not 16:9', () => {
    // 954 x 534 inner box with a 1376:768 plate: full width, 954 * 768 / 1376 high.
    const height = 954 * 768 / 1376;
    close(pictureBox({ width: 954, height: 534 }, { width: 1376, height: 768 }), { left: 0, top: (534 - height) / 2, width: 954, height });
  });
  it('keeps a portrait plate on the picture, centred', () => {
    close(pictureBox({ width: 800, height: 450 }, { width: 900, height: 1200 }), { left: (800 - 337.5) / 2, top: 0, width: 337.5, height: 450 });
  });
  it.each([
    ['an unknown plate size', undefined],
    ['a plate with no width', { width: 0, height: 900 }],
    ['a plate with no height', { width: 900, height: 0 }],
  ])('uses the whole stage for %s', (_name, plate) => {
    expect(pictureBox({ width: 960, height: 540 }, plate)).toEqual({ left: 0, top: 0, width: 960, height: 540 });
  });
  it('uses the whole (empty) stage before the stage is measured', () => {
    expect(pictureBox({ width: 0, height: 0 }, { width: 1376, height: 768 })).toEqual({ left: 0, top: 0, width: 0, height: 0 });
  });
});
