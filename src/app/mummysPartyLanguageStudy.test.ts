import { describe, expect, it } from 'vitest';
import english from './mummysPartyVoiceManifest.json';
import afrikaans from './mummysPartyVoiceManifest.af.json';
import timing from './mummysPartyTiming.json';
import storyRaw from '../../content/manor/fire-door.story.yaml?raw';
import { parse } from 'yaml';
import { createMummysPartyLanguagePair } from './mummysPartyLanguageStudy';

const mummysPartyLanguagePair = createMummysPartyLanguagePair(parse(storyRaw));

describe('Mummy’s Party language study', () => {
  it('pairs every recorded first-lesson line in both languages without using a stale text match', () => {
    const englishDialogue = english.lines.filter((line) => line.lineIndex >= -1);
    const afrikaansDialogue = afrikaans.lines.filter((line) => line.lineIndex >= -1);
    expect(englishDialogue).toHaveLength(20);
    expect(afrikaansDialogue).toHaveLength(20);
    for (const line of englishDialogue) {
      const displayedIndex = line.lineIndex === -1 ? 0 : line.lineIndex;
      const pair = mummysPartyLanguagePair(line.sceneId, displayedIndex, line.text, `/mummys-party/audio/en/${line.file}`);
      expect(pair?.en.text).toBe(line.text);
      expect(pair?.en.audioUrl).toContain(`/audio/en/${line.file}`);
      expect(pair?.af.audioUrl).toMatch(/\/audio\/af\/(ghost|mummy)-[a-f0-9]+\.mp3$/);
      expect(mummysPartyLanguagePair(line.sceneId, displayedIndex, pair!.af.text, pair!.af.audioUrl)?.en.text).toBe(line.text);
      expect(mummysPartyLanguagePair(line.sceneId, displayedIndex, `${line.text} changed`, pair!.en.audioUrl)).toBeUndefined();
      expect(mummysPartyLanguagePair(line.sceneId, displayedIndex, line.text, '/mummys-party/audio/en/stale.mp3')).toBeUndefined();
      expect(mummysPartyLanguagePair(line.sceneId, displayedIndex, line.text, undefined)).toBeUndefined();
    }
    expect(mummysPartyLanguagePair('opening_video', 0, 'caption', '/mummys-party/videos/opening_video.mp4')).toBeUndefined();
  });

  it('offers curated meaning links in both child paths', () => {
    const after = english.lines.find((line) => line.sceneId === 'spot_table_after' && line.lineIndex === 0)!;
    expect(mummysPartyLanguagePair(after.sceneId, 0, after.text, `/mummys-party/audio/en/${after.file}`)?.links.map((link) => link.af)).toContain('geen vlam nie');
    const max = english.lines.find((line) => line.sceneId === 'max_s1_01' && line.lineIndex === 0)!;
    expect(mummysPartyLanguagePair(max.sceneId, 0, max.text, `/mummys-party/audio/en/${max.file}`)?.links.some((link) => link.en === 'fire hazards')).toBe(true);
    const table = english.lines.find((line) => line.sceneId === 'spot_table' && line.lineIndex === 0)!;
    const pilotKeys = new Set(['spot_table:0', 'max_s1_01:0']);
    expect(timing.clips).toHaveLength(4);
    for (const line of english.lines.filter((entry) => entry.lineIndex >= -1)) {
      const lineIndex = line.lineIndex === -1 ? 0 : line.lineIndex;
      const pair = mummysPartyLanguagePair(line.sceneId, lineIndex, line.text, `/mummys-party/audio/en/${line.file}`)!;
      const hasPilotTiming = pilotKeys.has(`${line.sceneId}:${lineIndex}`);
      for (const locale of ['en', 'af'] as const) {
        if (!hasPilotTiming) {
          expect(pair[locale].words).toBeUndefined();
          continue;
        }
        const clip = timing.clips.find((entry) => entry.sceneId === line.sceneId && entry.lineIndex === lineIndex && entry.locale === locale)!;
        expect(pair[locale].audioUrl).toContain(`/audio/${locale}/${clip.file}`);
        expect(pair[locale].words?.map(({ text, startMs, endMs }) => ({ text, startMs, endMs }))).toEqual(clip.words);
        expect(pair[locale].words?.every((word) => word.start !== undefined && word.end !== undefined
          && word.end > word.start && word.endMs > word.startMs)).toBe(true);
      }
    }
    const tablePair = mummysPartyLanguagePair(table.sceneId, 0, table.text, `/mummys-party/audio/en/${table.file}`)!;
    expect(tablePair.soundSpelling?.[0]?.word.toLowerCase()).toBe('binne');
    expect(tablePair.soundSpelling?.[0]?.sound?.groups.map((group) => group.text)).toEqual(['bin', 'ne']);
    expect(tablePair.soundSpelling?.[0]?.spell?.map((letter) => letter.letter)).toEqual(['b', 'i', 'n', 'n', 'e']);
    expect(mummysPartyLanguagePair(max.sceneId, 0, max.text, `/mummys-party/audio/en/${max.file}`)?.soundSpelling).toBeUndefined();
  });
});
