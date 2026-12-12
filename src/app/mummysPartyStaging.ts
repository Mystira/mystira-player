import type { SceneStaging } from '../engine/local/compiler';
import type { StageLayer } from '../schema/node-base';

const mediaRoot = `${import.meta.env.BASE_URL}mummys-party/`;

/** Piece placements, as percentages of the 1376x768 party-room background, measured against party-room-full.jpg. */
export const piecePositions: Record<string, Pick<StageLayer, 'left' | 'bottom' | 'width' | 'height'>> = {
  'pumpkin-lantern': { left: 35.4, bottom: 28.3, width: 4.7 },
  // Standing on the tablecloth in front of the pumpkin.
  'candle-battery': { left: 37.2, bottom: 26.2, width: 2.4 },
  'paper-bats': { left: 14.5, bottom: 56, width: 7.5 },
  // Hazard state: the mummy has turned the sofa across the back door (pieces/sofa-turned.png, its near end at the door).
  // Low enough that the painted umbrella stand still shows above its back.
  sofa: { left: 82.3, bottom: 6, width: 17.7 },
  'plugs-six': { left: 10.8, bottom: 24, width: 7 },
  'plugs-two': { left: 12.1, bottom: 23.4, width: 5.47 },
  'smoke-alarm': { left: 65, bottom: 82, width: 5 },
  'meet-here-sign': { left: 80, bottom: 52, width: 10 },
  'arrow-left': { left: 28, bottom: 2, width: 11 },
  'arrow-right': { left: 65, bottom: 2, width: 11 },
  'fire-engine': { left: 5, bottom: 3, width: 34 },
  // pieces/fire-poster-rules.png, all six rules, in the blank frame on the shop wall.
  'fire-poster': { left: 7.4, bottom: 32, width: 11.5 },
  'potion-boilover': { left: 42, bottom: 10, width: 14 },
  'bag-of-sweets': { left: 42, bottom: 5, width: 10 },
  'blackened-pan': { left: 45, bottom: 8, width: 10 },
  'smoke-door': { left: 0, bottom: 0, width: 100, height: 100 },
  'smoke-ceiling': { left: 0, bottom: 0, width: 100, height: 100 },
};

function pathForPiece(name: string): string {
  if (name.startsWith('smoke-')) return `effects/${name}.png`;
  if (name.startsWith('arrow-') || name === 'meet-here-sign') return `svg/${name}.svg`;
  if (name === 'fire-poster') return 'pieces/fire-poster-rules.png';
  return `pieces/${name}.png`;
}

/** The fire-plan poster text on the hall wall, as the mummy crosses out and writes lines (plans/plan-N.png, full-frame). */
const firePlanStates: Record<string, number> = {
  max_s2_06: 0, max_s2_06_after: 1, max_s2_07_after: 2, max_s2_08_after: 3,
  max_s2_09: 3, max_s2_09_after: 4, max_s2_10: 4, max_s2_10_after: 4,
};

/** The mummy's phone screen on each call scene (poses/mummy/mummy-<pose>.png). */
const mummyPhonePoses: Record<string, string> = {
  zoe_s3_11: 'phone-numbers', zoe_s3_11_after: 'phone-connected',
  zoe_s3_12: 'phone-connected', zoe_s3_12_after: 'phone-onourway',
  max_s2_09: 'phone-2names',
  max_s3_14: 'phone-numbers', max_s3_15_after: 'phone-onourway',
};

/** The pose a cast member shows on a scene, including the mummy's phone-screen states; shared with the media preview. */
export function castPose(sceneId: string, characterId: string, pose?: string | null): string | undefined {
  return (characterId === 'mummy' ? mummyPhonePoses[sceneId] : undefined) ?? pose ?? undefined;
}

/** The scene fields staging reads, so the media preview can stage its draft scenes the same way. */
export type StagedScene = {
  id: string;
  media: { image?: string | null; video?: string | null };
  metadata?: unknown;
  cast?: { character_id: string; slot?: string | null; pose?: string | null }[] | null;
};

/** Temporary staging for this supplied demo. The authored story still needs structured piece placements. */
export function stageMummysParty(scene: StagedScene): SceneStaging {
  if (scene.media.video) return { layers: [], imageForCast };
  if (/\/mummys-party\/layouts\/[^/]+\.jpg$/.test(scene.media.image ?? '')) return { layers: [], imageForCast };
  const instruction = scene.metadata && typeof scene.metadata === 'object' && 'creative_instruction' in scene.metadata
    ? String(scene.metadata.creative_instruction ?? '') : '';
  const pieces = instruction.split('Pieces:')[1] ?? '';
  const paintedAlarm = /(?:party-room|pootions-shop)\.jpg$/.test(scene.media.image ?? '');
  const layers: StageLayer[] = Object.keys(piecePositions).filter((name) => new RegExp(`\\b${name}\\b`).test(pieces))
    .filter((name) => !(paintedAlarm && name === 'smoke-alarm'))
    .filter((name) => !(scene.id === 'max_s1_03' && name === 'sofa'))
    .map((name) => {
      const position = { ...piecePositions[name]! };
      let file = pathForPiece(name);
      // Safe state: the sofa is back in front of the fireplace, facing the room, where party-room-full.jpg shows it.
      if (name === 'sofa' && /sofa (?:pushed away|clear of)/.test(pieces)) { position.left = 50.2; position.bottom = 21.7; position.width = 21.3; }
      else if (name === 'sofa') file = 'pieces/sofa-turned.png';
      // On the wall above the lamp, clear of the mummy case, the window lights and the string lights.
      if (name === 'paper-bats' && /paper-bats (?:moved (?:from the lamp )?to|on) the wall/.test(pieces)) { position.left = 14; position.bottom = 70; position.width = 9; }
      if (name === 'fire-poster' && /shown large, close up/.test(pieces)) { position.left = 40.5; position.bottom = 7; position.width = 19; }
      return { id: name, imageUrl: `${mediaRoot}${file}`, alt: '', ...position, ...(name.startsWith('smoke-') ? { overlay: true } : {}) };
    });
  for (const member of scene.cast ?? []) {
    if (member.character_id !== 'ghost') continue;
    const left = member.slot === 'left' ? 8.5 : member.slot === 'right' ? 64.5 : 36.5;
    const glow = member.pose ? `poses/ghost/ghost-${member.pose}-glow.svg` : 'characters/ghost-glow.svg';
    layers.push({ id: 'ghost-glow', imageUrl: `${mediaRoot}${glow}`, alt: '', left, bottom: 1, width: 27, height: 65 });
  }
  const plan = firePlanStates[scene.id];
  if (plan !== undefined) layers.unshift({ id: 'fire-plan', imageUrl: `${mediaRoot}plans/plan-${plan}.png`, alt: '', left: 0, bottom: 0, width: 100, height: 100 });
  if (!mummyPhonePoses[scene.id]) return { layers, imageForCast };
  return {
    layers,
    imageForCast: (imageUrl, pose) => imageForCast(imageUrl, /\/characters\/mummy\.png$/.test(imageUrl) ? castPose(scene.id, 'mummy', pose) : pose),
  };
}

function imageForCast(imageUrl: string, pose?: string): string {
  if (!pose) return imageUrl;
  return imageUrl.replace(/\/characters\/([^/]+)\.png$/, (_match, name: string) => `/poses/${name}/${name}-${pose}.png`);
}
