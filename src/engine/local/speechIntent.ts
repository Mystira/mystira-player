import type { SceneYaml } from '../../schema/story-yaml';

/**
 * What a Story scene says about its spoken lines (S8, staged-scenes requirement 13.13, locked 2 December 2026).
 * - `authored`: the scene has lines, spoken as written.
 * - `silent`: the author wrote `lines: []`. No dialogue line and no narration from `description`, even beside a
 *   recorded `media.audio` clip. Task, question and feedback speech are separate fields and still speak.
 * - `unresolved`: the scene has no `lines` key. The author has not said what is spoken, so the scene cannot publish
 *   until its content owner supplies lines or approves `[]` (`scripts/check-content.py --publication` rejects it).
 */
export type SpeechIntent = 'authored' | 'silent' | 'unresolved';

export function speechIntent(scene: Pick<SceneYaml, 'lines'>): SpeechIntent {
  if (scene.lines === undefined) return 'unresolved';
  return scene.lines.length ? 'authored' : 'silent';
}

/**
 * How the local engine presents an `unresolved` scene.
 * - `silent` (the default): no line.
 * - `demo-narration`: the Player's earlier demo behaviour, a Narrator line made from `description` with the scene's
 *   clip. **Unresolved demo behaviour**, for the local demo only, until each scene's content ruling arrives. It is
 *   never a published Step: a Host never derives speech from `description`.
 */
export type UnresolvedLines = 'silent' | 'demo-narration';
