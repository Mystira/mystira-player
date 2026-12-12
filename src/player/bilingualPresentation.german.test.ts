import { describe, expect, it } from 'vitest';
import { createBilingualPresentationLookup } from './bilingualPresentation';

const base = {
  sceneId: 'door', lineIndex: 0,
  en: { text: 'Fire!', clipUrl: '/clips/en.mp3' },
  af: { text: 'Vuur!', clipUrl: '/clips/af.mp3' },
};
const find = (entry: unknown) => createBilingualPresentationLookup({ version: 1, pairs: [entry] })!('door', 0, 'Fire!', '/clips/en.mp3');

describe('optional German entry in the v1 record', () => {
  it('keeps German text without a clip, for the browser German voice', () => {
    expect(find({ ...base, de: { text: 'Feuer!' } })?.de).toEqual({ text: 'Feuer!' });
  });
  it('keeps a German clip and its verified timing', () => {
    const pair = find({ ...base, de: { text: 'Feuer!', clipUrl: '/clips/de.mp3' },
      timing: { de: { clipUrl: '/clips/de.mp3', verified: true, words: [{ start: 0, end: 6, text: 'Feuer!', startMs: 0, endMs: 500 }] } } });
    expect(pair?.de?.audioUrl).toBe('/clips/de.mp3');
    expect(pair?.de?.words).toHaveLength(1);
  });
  it('drops invalid German on its own and keeps the English/Afrikaans pair', () => {
    for (const de of [{ text: '  ' }, { text: 'Feuer!', clipUrl: 'javascript:alert(1)' }, { text: 'Feuer!', clipUrl: '/clips/en.mp3' }, { text: 'Feuer!', clipUrl: './clips/af.mp3' }, { text: 'Feuer!', clipUrl: 'https://player.invalid/clips/en.mp3' }, 'Feuer!']) {
      const pair = find({ ...base, de });
      expect(pair?.af.text).toBe('Vuur!');
      expect(pair?.de).toBeUndefined();
    }
  });
});
