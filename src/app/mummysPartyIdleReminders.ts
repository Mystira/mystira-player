/** Provisional, answer-neutral reminders for the three hazard scenes only. */
const reminders: Record<string, { task: string; text: string }> = {
  spot_corner: {
    task: 'Find the hazard in this corner. Tap it.',
    text: 'Take another look around this corner.',
  },
  spot_backdoor: {
    task: 'Find the hazard by the back door. Tap it.',
    text: 'Look closely near the back door.',
  },
  spot_lights: {
    task: 'Find the hazard by the lights. Tap it.',
    text: 'Take another look near the lights.',
  },
};

export function mummysPartyIdleReminder(sceneId: string, exactTaskText: string): string | undefined {
  const entry = reminders[sceneId];
  return entry?.task === exactTaskText ? entry.text : undefined;
}
