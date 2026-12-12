/** A box inside the stage, in stage pixels. */
export type PictureBox = { left: number; top: number; width: number; height: number };

/**
 * Where the stage picture is actually painted. The picture is shown with `object-fit: contain`, centred, so a plate
 * whose proportions differ from the stage's is letterboxed, with bars top and bottom or left and right. Tap regions
 * are fractions of the plate, so they must be placed in this box, never in the stage box (staged-scenes requirement
 * 8.1). Until the plate's own size is known, the plate is assumed to fill the stage.
 */
export function pictureBox(stage: { width: number; height: number }, plate?: { width: number; height: number }): PictureBox {
  const full = { left: 0, top: 0, width: stage.width, height: stage.height };
  if (!plate || !(plate.width > 0 && plate.height > 0) || !(stage.width > 0 && stage.height > 0)) return full;
  const scale = Math.min(stage.width / plate.width, stage.height / plate.height);
  const width = plate.width * scale;
  const height = plate.height * scale;
  return { left: (stage.width - width) / 2, top: (stage.height - height) / 2, width, height };
}
