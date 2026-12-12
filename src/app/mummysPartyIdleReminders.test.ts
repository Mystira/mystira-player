import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import storyText from '../../content/manor/fire-door.story.yaml?raw';
import { mummysPartyIdleReminder } from './mummysPartyIdleReminders';

const story = parse(storyText) as { scenes: Array<{ id: string; task?: { text: string } }> };
const expected = [
  ['spot_corner', 'Take another look around this corner.'],
  ['spot_backdoor', 'Look closely near the back door.'],
  ['spot_lights', 'Take another look near the lights.'],
] as const;

describe('Fire Door answer-neutral idle reminders', () => {
  it.each(expected)('binds only to the current exact task in %s', (sceneId, reminder) => {
    const scene = story.scenes.find((item) => item.id === sceneId);
    expect(scene?.task?.text).toBeTruthy();
    expect(mummysPartyIdleReminder(sceneId, scene!.task!.text)).toBe(reminder);
    expect(mummysPartyIdleReminder(sceneId, `${scene!.task!.text} changed`)).toBeUndefined();
    expect(mummysPartyIdleReminder('other-scene', scene!.task!.text)).toBeUndefined();
  });

  it('does not expose the prior answer cues or unrelated practice hints', () => {
    expect(JSON.stringify(expected)).not.toMatch(/paper|hot|plugged|socket|blocked/i);
    expect(mummysPartyIdleReminder('q1', 'Tap where to look.')).toBeUndefined();
  });
});
