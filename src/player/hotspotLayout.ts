import type { Region } from '../schema/node-base';

const EDGE_TOLERANCE_PX = 0.01;

/** A tap target placed on the stage, as fractions of the stage's width and height. */
export type PlacedHotspot = { id: string; left: number; top: number; width: number; height: number };

/**
 * Places tap targets on a stage of the given pixel size. Each target keeps its authored centre and grows to at
 * least `minTarget` pixels each way (never smaller than authored), shifted only to stay inside the stage.
 * Returns undefined when the full-size targets cannot all fit without overlapping, so the caller shows the
 * visible choice list instead. Collisions are never settled by stacking order or by shrinking a target.
 */
export function layoutHotspots(spots: readonly { id: string; region: Region }[], stage: { width: number; height: number }, minTarget: number): PlacedHotspot[] | undefined {
  const { width: W, height: H } = stage;
  if (!(W > 0 && H > 0)) return undefined;
  const boxes: { id: string; left: number; top: number; width: number; height: number }[] = [];
  for (const { id, region } of spots) {
    const authored = region.shape === 'rect'
      ? { x: region.x * W, y: region.y * H, w: region.w * W, h: region.h * H }
      : { x: (region.x - region.r) * W, y: (region.y - region.r) * H, w: region.r * 2 * W, h: region.r * 2 * H };
    const width = Math.max(authored.w, minTarget);
    const height = Math.max(authored.h, minTarget);
    if (width > W || height > H) return undefined;
    const left = Math.min(Math.max(authored.x + authored.w / 2 - width / 2, 0), W - width);
    const top = Math.min(Math.max(authored.y + authored.h / 2 - height / 2, 0), H - height);
    boxes.push({ id, left, top, width, height });
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!, b = boxes[j]!;
      // Touching edges are fine; any shared area is a collision. The tolerance absorbs floating-point error where
      // authored boxes meet exactly (0.3 + 0.265 is 0.5650000000000001).
      if (a.left < b.left + b.width - EDGE_TOLERANCE_PX && b.left < a.left + a.width - EDGE_TOLERANCE_PX
        && a.top < b.top + b.height - EDGE_TOLERANCE_PX && b.top < a.top + a.height - EDGE_TOLERANCE_PX) return undefined;
    }
  }
  return boxes.map((box) => ({ id: box.id, left: box.left / W, top: box.top / H, width: box.width / W, height: box.height / H }));
}
