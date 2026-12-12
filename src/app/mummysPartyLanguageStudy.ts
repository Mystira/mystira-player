import english from './mummysPartyVoiceManifest.json';
import afrikaans from './mummysPartyVoiceManifest.af.json';
import timing from './mummysPartyTiming.json';
import translations from '../../content/manor/fire-door.af.preview.json';
import german from '../../content/manor/fire-door.de.second-language.json';
import type { LanguagePair } from '../player/LanguageExplorer';
import { createBilingualPresentationLookup, type BilingualPresentationV1, type LanguagePairLookup, type TextSpan } from '../player/bilingualPresentation';

type AuthoredScene = { id: string; description: string; active_character: string | null; lines?: { speaker: string; text: string }[] };
export type { LanguagePairLookup } from '../player/bilingualPresentation';

// Curated concept links for the demo. Translation is often many-to-one, so these
// are phrases, not automatically aligned individual words.
const links: Record<string, LanguagePair['links']> = {
  'spot_table:0': [
    { en: 'fire hazard', af: 'Brandgevaar' },
    { en: 'trap us inside', af: 'ons binne vaskeer' },
  ],
  'spot_table_after:0': [
    { en: 'Battery candles', af: 'Batterykerse' },
    { en: 'no flame', af: 'geen vlam nie' },
  ],
  'max_s1_01:0': [
    { en: 'fire hazards', af: 'brandgevare' },
    { en: 'Tell him', af: 'Sê vir hom' },
  ],
  'max_s1_01:1': [
    { en: 'real candle', af: 'Regte kers' },
  ],
};

export function createMummysPartyLanguagePair(story: { scenes: AuthoredScene[] }): LanguagePairLookup {
  // Capture the English copy before the local Afrikaans overlay mutates the story.
  const authoredScenes = new Map(story.scenes.map((scene) => [scene.id, {
    description: scene.description,
    active_character: scene.active_character,
    lines: scene.lines?.map((line) => ({ speaker: line.speaker, text: line.text })),
  }]));
  const asset = (locale: 'en' | 'af', file: string) => `${import.meta.env.BASE_URL}mummys-party/audio/${locale}/${file}`;
  const span = (source: string, phrase: string): TextSpan => {
    const start = source.toLowerCase().indexOf(phrase.toLowerCase());
    if (start < 0) throw new Error(`Invalid language study phrase: ${phrase}.`);
    return { start, end: start + phrase.length, text: source.slice(start, start + phrase.length) };
  };
  const timedWords = (sceneId: string, entry: typeof english.lines[number], locale: 'en' | 'af') => {
    const clip = timing.clips.find((item) => item.sceneId === sceneId && item.lineIndex === entry.lineIndex && item.locale === locale && item.text === entry.text && item.file === entry.file);
    if (!clip) return undefined;
    let cursor = 0;
    const words = clip.words.map((word) => {
      const start = entry.text.indexOf(word.text, cursor);
      if (start < 0) throw new Error(`Invalid generated timing text for ${sceneId}.`);
      cursor = start + word.text.length;
      return { start, end: cursor, text: word.text, startMs: word.startMs, endMs: word.endMs };
    });
    // The product owner accepted these four exact clips for a provisional demo.
    // Pedagogical review and broader timing coverage remain tracked separately.
    return { clipUrl: asset(locale, entry.file), verified: true, words };
  };
  const pairs: BilingualPresentationV1['pairs'] = [];
  for (const en of english.lines) {
    if (en.lineIndex === -2) continue;
    const af = afrikaans.lines.find((entry) => entry.sceneId === en.sceneId && entry.lineIndex === en.lineIndex);
    if (!af) continue;
    const sceneId = en.sceneId;
    const lineIndex = en.lineIndex === -1 ? 0 : en.lineIndex;
    const authored = authoredScenes.get(sceneId);
    const translated = translations.scenes[sceneId as keyof typeof translations.scenes];
    const expected = (scene: { description: string; lines?: ({ text: string } | string)[] } | undefined) => {
      const line = scene?.lines?.[lineIndex];
      return typeof line === 'string' ? line : line?.text ?? (!scene?.lines?.length && lineIndex === 0 ? scene?.description : undefined);
    };
    const speaker = authored?.lines?.[lineIndex]?.speaker ?? (!authored?.lines?.length ? authored?.active_character : undefined);
    if (expected(authored) !== en.text || expected(translated) !== af.text || speaker !== en.speaker || speaker !== af.speaker) continue;
    const key = `${sceneId}:${lineIndex}`;
    const germanLine = (german.lines as Record<string, { en: string; de: string } | undefined>)[key];
    const phrases = links[key] ?? [];
    const soundSpelling: BilingualPresentationV1['pairs'][number]['soundSpelling'] = key === 'spot_table:0' ? [{
      id: 'af-binne-demo',
      word: span(af.text, 'binne'),
      reviewed: true,
      ageGroups: ['3-5', '6-9'],
      sound: {
        groups: [
          { text: 'bin', clipUrl: asset('af', 'study-binne-bin.mp3') },
          { text: 'ne', clipUrl: asset('af', 'study-binne-ne.mp3') },
        ],
        blendClipUrl: asset('af', 'study-binne-blend.mp3'),
        wordClipUrl: asset('af', 'study-binne-word.mp3'),
      },
      spell: ['b', 'i', 'n', 'n', 'e'].map((letter) => ({ letter, clipUrl: asset('af', `study-letter-${letter}.mp3`) })),
    }] : undefined;
    pairs.push({ sceneId, lineIndex,
      en: { text: en.text, clipUrl: asset('en', en.file) },
      af: { text: af.text, clipUrl: asset('af', af.file) },
      // Unreviewed demo German, spoken by the browser voice. It is attached only while its English still matches.
      ...(germanLine?.en === en.text ? { de: { text: germanLine.de } } : {}),
      links: phrases.map((link, index) => ({ id: `${key}:${index}`, en: span(en.text, link.en), af: span(af.text, link.af) })),
      timing: { en: timedWords(sceneId, en, 'en'), af: timedWords(sceneId, af, 'af') }, soundSpelling });
  }
  return createBilingualPresentationLookup({ version: 1, pairs })!;
}
