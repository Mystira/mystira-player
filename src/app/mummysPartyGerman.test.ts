import { describe, expect, it, vi } from 'vitest';
import english from './mummysPartyVoiceManifest.json';
import storyRaw from '../../content/manor/fire-door.story.yaml?raw';
import { parse } from 'yaml';

// One stored English source is reworded, as if the English line had changed after the German was written.
vi.mock('../../content/manor/fire-door.de.second-language.json', async (importOriginal) => {
  const actual = (await importOriginal()) as { default: { lines: Record<string, { en: string; de: string }> } };
  const lines = { ...actual.default.lines, 'spot_corner:0': { ...actual.default.lines['spot_corner:0']!, en: 'An older wording' } };
  return { default: { ...actual.default, lines } };
});

describe('provisional German for the first piece', () => {
  it('attaches German to every comparable line whose English still matches, and drops it where it does not', async () => {
    const { createMummysPartyLanguagePair } = await import('./mummysPartyLanguageStudy');
    const lookup = createMummysPartyLanguagePair(parse(storyRaw));
    const lines = english.lines.filter((line) => line.lineIndex >= -1);
    expect(lines).toHaveLength(20);
    for (const line of lines) {
      const lineIndex = line.lineIndex === -1 ? 0 : line.lineIndex;
      const pair = lookup(line.sceneId, lineIndex, line.text, `/mummys-party/audio/en/${line.file}`);
      if (`${line.sceneId}:${lineIndex}` === 'spot_corner:0') expect(pair?.de).toBeUndefined();
      else {
        expect(pair?.de?.text.trim().length).toBeGreaterThan(0);
        expect(pair?.de?.audioUrl).toBeUndefined();
      }
    }
  });
});
