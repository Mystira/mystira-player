import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import storyText from '../../content/manor/fire-door.story.yaml?raw';
import taskCopy from './mummysPartyTaskTranslations.json';
import { mummysPartyTaskTranslation } from './mummysPartyTaskTranslations';

const story = parse(storyText) as { scenes: Array<{ id: string; task?: { text: string } }> };

describe('provisional Fire Door task translations', () => {
  it('binds each task only to the exact current scene and English text', () => {
    expect(Object.keys(taskCopy)).toHaveLength(35);
    expect(Object.keys(taskCopy).sort()).toEqual(story.scenes.filter((scene) => scene.task).map((scene) => scene.id).sort());
    for (const [sceneId, entry] of Object.entries(taskCopy)) {
      const scene = story.scenes.find((item) => item.id === sceneId);
      expect(scene?.task?.text, sceneId).toBe(entry.en);
      expect(mummysPartyTaskTranslation(sceneId, entry.en)).toEqual(entry.translations);
      expect(mummysPartyTaskTranslation(sceneId, `${entry.en} changed`)).toBeUndefined();
      expect(mummysPartyTaskTranslation('other-scene', entry.en)).toBeUndefined();
      expect(Object.keys(entry.translations).sort()).toEqual(['af', 'de', 'es-MX', 'fr', 'zu'].sort());
    }
  });

  it('does not contain a private audio URL', () => {
    expect(JSON.stringify(taskCopy)).not.toMatch(/\.mp3|audioUrl|clipUrl|https?:\/\//i);
  });

  it('includes the three screenshot hazard tasks from Story’s expanded handoff', () => {
    for (const sceneId of ['spot_corner', 'spot_backdoor', 'spot_lights']) {
      const scene = story.scenes.find((item) => item.id === sceneId);
      expect(scene?.task?.text).toBeTruthy();
      expect(Object.keys(mummysPartyTaskTranslation(sceneId, scene!.task!.text) ?? {})).toHaveLength(5);
    }
  });
});
