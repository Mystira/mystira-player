import { describe, expect, it } from 'vitest';
import { createBilingualPresentationLookup, type BilingualPresentationV1 } from './bilingualPresentation';

const pair: BilingualPresentationV1['pairs'][number] = {
  sceneId: 'door', lineIndex: 0,
  en: { text: 'Fire, fire!', clipUrl: '/clips/en.mp3' },
  af: { text: 'Vuur, vuur!', clipUrl: '/clips/af.mp3' },
  links: [{ id: 'second-fire', en: { start: 6, end: 10, text: 'fire' }, af: { start: 6, end: 10, text: 'vuur' } }],
  timing: { en: { clipUrl: '/clips/en.mp3', verified: true, words: [
    { start: 0, end: 5, text: 'Fire,', startMs: 0, endMs: 400 },
    { start: 6, end: 11, text: 'fire!', startMs: 450, endMs: 800 },
  ] } },
};
const lookup = (entry: unknown) => createBilingualPresentationLookup({ version: 1, pairs: [entry] });

describe('optional bilingual presentation record', () => {
  it('accepts the exact active line and clip in either language with authored spans and verified timing', () => {
    const find = lookup(pair)!;
    expect(find('door', 0, 'Fire, fire!', '/clips/en.mp3')?.links[0]?.enSpan).toEqual({ start: 6, end: 10 });
    expect(find('door', 0, 'Vuur, vuur!', '/clips/af.mp3')?.af.audioUrl).toBe('/clips/af.mp3');
    expect(find('door', 0, 'Fire, fire!', '/clips/en.mp3')?.en.words).toHaveLength(2);
    expect(find('door', 0, 'Fire, fire!', '/clips/en.mp3')?.en.words?.[1]).toMatchObject({ start: 6, end: 11 });
    expect(find('door', 0, 'Fire, fire!', '/clips/stale.mp3')).toBeUndefined();
    expect(find('door', 0, 'Fire, fire! changed', '/clips/en.mp3')).toBeUndefined();
    expect(find('other', 0, 'Fire, fire!', '/clips/en.mp3')).toBeUndefined();
  });

  it('omits invalid records and duplicate scene-line keys', () => {
    expect(createBilingualPresentationLookup({ version: 2, pairs: [pair] })).toBeUndefined();
    expect(lookup({ ...pair, af: { ...pair.af, clipUrl: '' } })!('door', 0, pair.en.text, pair.en.clipUrl)).toBeUndefined();
    expect(lookup({ ...pair, lineIndex: -1 })!('door', 0, pair.en.text, pair.en.clipUrl)).toBeUndefined();
    expect(createBilingualPresentationLookup({ version: 1, pairs: [pair, pair] })!('door', 0, pair.en.text, pair.en.clipUrl)).toBeUndefined();
  });

  it('retains readable pairs while omitting invalid links or unverified and stale timing', () => {
    const find = lookup({ ...pair,
      links: [{ id: 'wrong', en: { start: 0, end: 4, text: 'fire' }, af: pair.links![0]!.af }],
      timing: { en: { ...pair.timing!.en, clipUrl: '/clips/stale.mp3' }, af: { clipUrl: pair.af.clipUrl, verified: false, words: [] } },
    })!;
    const result = find('door', 0, pair.en.text, pair.en.clipUrl);
    expect(result?.links).toEqual([]);
    expect(result?.en.words).toBeUndefined();
    expect(result?.af.words).toBeUndefined();
  });

  it('preserves offsets when timing covers only part of the sentence', () => {
    const find = lookup({ ...pair, timing: { en: { clipUrl: pair.en.clipUrl, verified: true,
      words: [{ start: 6, end: 11, text: 'fire!', startMs: 100, endMs: 400 }] } } })!;
    expect(find('door', 0, pair.en.text, pair.en.clipUrl)?.en.words).toEqual([
      { start: 6, end: 11, text: 'fire!', startMs: 100, endMs: 400 },
    ]);
  });

  it('exposes only reviewed, age-scoped sound and letter recordings', () => {
    const approved = { id: 'vuur', word: { start: 6, end: 10, text: 'vuur' }, reviewed: true, ageGroups: ['6-9'],
      sound: { groups: [{ text: 'v', clipUrl: '/sound/v.mp3' }, { text: 'uur', clipUrl: '/sound/uur.mp3' }], blendClipUrl: '/sound/blend.mp3', wordClipUrl: '/sound/vuur.mp3' },
      spell: [...'vuur'].map((letter, index) => ({ letter, clipUrl: `/letters/${index}.mp3` })) };
    const find = lookup({ ...pair, soundSpelling: [approved, { ...approved, id: 'unreviewed', reviewed: false }] })!;
    expect(find('door', 0, pair.en.text, pair.en.clipUrl)?.soundSpelling).toHaveLength(1);
    const partial = lookup({ ...pair, soundSpelling: [{ ...approved, sound: { ...approved.sound, groups: [{ text: 'wrong', clipUrl: '/sound/wrong.mp3' }] } }] })!;
    expect(partial('door', 0, pair.en.text, pair.en.clipUrl)?.soundSpelling?.[0]).toMatchObject({ spell: approved.spell });
    expect(partial('door', 0, pair.en.text, pair.en.clipUrl)?.soundSpelling?.[0]?.sound).toBeUndefined();
    const missing = lookup({ ...pair, soundSpelling: [{ ...approved, sound: undefined, spell: [{ letter: 'v', clipUrl: '' }] }] })!;
    expect(missing('door', 0, pair.en.text, pair.en.clipUrl)?.soundSpelling).toBeUndefined();
  });
});
