import type { StoryYaml } from '../schema/story-yaml';
import demoPlateManifest from './mummysPartyDemoPlates.json';
import { assessmentDemoPlateHashes, demoHitRects } from './mummysPartyDemoHitRects';

/** Owner-approved labelled ZIP JPGs for the immediate dev demo. Story media and Release pins are separate. */
const plates = demoPlateManifest.plates as Record<string, { zipEntry: string; sha256: string; width: number; height: number }>;

export function applyMummysPartyDemoPlates(story: StoryYaml): StoryYaml {
  return {
    ...story,
    scenes: story.scenes.map((scene) => {
      if (!Object.hasOwn(plates, scene.id)) return scene;
      const approvedHash = assessmentDemoPlateHashes[scene.id];
      if (approvedHash && plates[scene.id]?.sha256 !== approvedHash) {
        throw new Error(`Assessment demo geometry is not bound to the approved JPG for ${scene.id}.`);
      }
      const rectangles = demoHitRects[scene.id];
      return {
        ...scene,
        media: { ...scene.media, image: `${import.meta.env.BASE_URL}mummys-party/layouts/${scene.id}.jpg` },
        // The exact JPG already paints these actors, props and captions. Keep their spoken lines and choices.
        cast: [],
        overlays: [],
        ...(scene.id === 'q1_where' ? { branches: [...scene.branches].sort((a, b) =>
          ['poster', 'cat', 'witch'].indexOf(a.object_id ?? '') - ['poster', 'cat', 'witch'].indexOf(b.object_id ?? '')) } : {}),
        ...(rectangles && scene.objects ? { objects: scene.objects.map((object) => {
          const bounds = rectangles[object.id];
          return bounds ? { ...object, geometry: { ...(object.geometry ?? {}), bounds: [...bounds] } } : object;
        }) } : {}),
      };
    }),
  };
}

export { demoPlateManifest };
