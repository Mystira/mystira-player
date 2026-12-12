import type { LanguagePair } from './LanguageExplorer';
import type { AgeGroupId } from '../engine/types';

export type TextSpan = { start: number; end: number; text: string };
export type BilingualPresentationV1 = {
  version: 1;
  pairs: Array<{
    sceneId: string;
    lineIndex: number;
    en: { text: string; clipUrl: string };
    af: { text: string; clipUrl: string };
    /** Optional, additive in version 1: German as a second language. Without a clip it is spoken by the browser's German voice. */
    de?: { text: string; clipUrl?: string };
    links?: Array<{ id: string; en: TextSpan; af: TextSpan }>;
    soundSpelling?: Array<{
      id: string;
      word: TextSpan;
      reviewed: boolean;
      ageGroups: AgeGroupId[];
      sound?: { groups: Array<{ text: string; clipUrl: string }>; blendClipUrl: string; wordClipUrl: string };
      spell?: Array<{ letter: string; clipUrl: string }>;
    }>;
    timing?: Partial<Record<'en' | 'af' | 'de', {
      clipUrl: string;
      verified: boolean;
      words: Array<TextSpan & { startMs: number; endMs: number }>;
    }>>;
  }>;
};

export type LanguagePairLookup = (sceneId: string, lineIndex: number, currentText: string, currentAudioUrl: string | undefined) => LanguagePair | undefined;

type RecordValue = Record<string, unknown>;
const object = (value: unknown): value is RecordValue => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonblank = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const ageGroups = new Set<AgeGroupId>(['1-2', '3-5', '6-9', '10-12', '13-18', '19+']);

function clipUrl(value: unknown): value is string {
  if (!nonblank(value)) return false;
  try {
    const url = new URL(value, 'https://player.invalid/');
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
  } catch { return false; }
}

function span(value: unknown, source: string): value is TextSpan {
  return object(value) && Number.isInteger(value.start) && Number.isInteger(value.end)
    && (value.start as number) >= 0 && (value.end as number) > (value.start as number)
    && (value.end as number) <= source.length && nonblank(value.text)
    && source.slice(value.start as number, value.end as number) === value.text;
}

function words(value: unknown, source: string, activeClip: string): LanguagePair['en']['words'] {
  if (!object(value) || value.verified !== true || value.clipUrl !== activeClip || !Array.isArray(value.words) || !value.words.length) return undefined;
  let previousEnd = 0;
  let previousMs = 0;
  const result: NonNullable<LanguagePair['en']['words']> = [];
  for (const word of value.words) {
    if (!span(word, source)) return undefined;
    const timed = word as TextSpan & Record<string, unknown>;
    if (typeof timed.startMs !== 'number' || typeof timed.endMs !== 'number'
      || !Number.isFinite(timed.startMs) || !Number.isFinite(timed.endMs) || timed.startMs < previousMs
      || timed.endMs <= timed.startMs || timed.start < previousEnd) return undefined;
    result.push({ text: timed.text, start: timed.start, end: timed.end, startMs: timed.startMs, endMs: timed.endMs });
    previousEnd = timed.end;
    previousMs = timed.endMs;
  }
  return result;
}

function soundSpelling(value: unknown, afText: string): LanguagePair['soundSpelling'] {
  if (!Array.isArray(value)) return undefined;
  const result: NonNullable<LanguagePair['soundSpelling']> = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!object(entry) || entry.reviewed !== true || !nonblank(entry.id) || seen.has(entry.id)
      || !span(entry.word, afText) || !/^[\p{L}]+$/u.test(entry.word.text)
      || !Array.isArray(entry.ageGroups) || !entry.ageGroups.length
      || !entry.ageGroups.every((age) => ageGroups.has(age)) || new Set(entry.ageGroups).size !== entry.ageGroups.length) continue;
    const word = entry.word.text;
    const sound = object(entry.sound) && Array.isArray(entry.sound.groups) && entry.sound.groups.length
      && entry.sound.groups.every((group) => object(group) && nonblank(group.text) && /^[\p{L}]+$/u.test(group.text) && clipUrl(group.clipUrl))
      && entry.sound.groups.map((group: RecordValue) => group.text).join('').toLocaleLowerCase('af-ZA') === word.toLocaleLowerCase('af-ZA')
      && clipUrl(entry.sound.blendClipUrl) && clipUrl(entry.sound.wordClipUrl)
      ? { groups: entry.sound.groups as { text: string; clipUrl: string }[], blendClipUrl: entry.sound.blendClipUrl, wordClipUrl: entry.sound.wordClipUrl } : undefined;
    const letters = Array.from(word.toLocaleLowerCase('af-ZA'));
    const spell = Array.isArray(entry.spell) && entry.spell.length === letters.length
      && entry.spell.every((item, index) => object(item) && typeof item.letter === 'string' && item.letter.toLocaleLowerCase('af-ZA') === letters[index] && clipUrl(item.clipUrl))
      ? entry.spell as { letter: string; clipUrl: string }[] : undefined;
    if (!sound && !spell) continue;
    seen.add(entry.id);
    result.push({ id: entry.id, word, ageGroups: entry.ageGroups as AgeGroupId[], ...(sound ? { sound } : {}), ...(spell ? { spell } : {}) });
  }
  return result.length ? result : undefined;
}

function validatedPair(value: unknown): LanguagePair | undefined {
  if (!object(value) || !nonblank(value.sceneId) || !Number.isInteger(value.lineIndex) || (value.lineIndex as number) < 0
    || !object(value.en) || !object(value.af) || !nonblank(value.en.text) || !nonblank(value.af.text)
    || !clipUrl(value.en.clipUrl) || !clipUrl(value.af.clipUrl) || value.en.clipUrl === value.af.clipUrl) return undefined;
  const en = value.en as { text: string; clipUrl: string };
  const af = value.af as { text: string; clipUrl: string };
  const seen = new Set<string>();
  const links: LanguagePair['links'] = [];
  if (Array.isArray(value.links)) for (const link of value.links) {
    if (!object(link) || !nonblank(link.id) || seen.has(link.id) || !span(link.en, en.text) || !span(link.af, af.text)) continue;
    seen.add(link.id);
    links.push({ id: link.id, en: link.en.text, af: link.af.text,
      enSpan: { start: link.en.start, end: link.en.end }, afSpan: { start: link.af.start, end: link.af.end } });
  }
  const timing = object(value.timing) ? value.timing : {};
  // German is optional: an invalid entry is dropped on its own and never removes the English/Afrikaans pair.
  // Clips are compared after resolving, so './clips/en.mp3' and '/clips/en.mp3' count as the same file.
  const resolved = (url: string) => new URL(url, 'https://player.invalid/').href;
  const de = object(value.de) && nonblank(value.de.text) && (value.de.clipUrl === undefined || clipUrl(value.de.clipUrl))
    && (typeof value.de.clipUrl !== 'string' || (resolved(value.de.clipUrl) !== resolved(en.clipUrl) && resolved(value.de.clipUrl) !== resolved(af.clipUrl)))
    ? { text: value.de.text, ...(typeof value.de.clipUrl === 'string' ? { audioUrl: value.de.clipUrl, words: words(timing.de, value.de.text, value.de.clipUrl) } : {}) }
    : undefined;
  return { sceneId: value.sceneId, lineIndex: value.lineIndex as number,
    en: { text: en.text, audioUrl: en.clipUrl, words: words(timing.en, en.text, en.clipUrl) },
    af: { text: af.text, audioUrl: af.clipUrl, words: words(timing.af, af.text, af.clipUrl) },
    ...(de ? { de } : {}), links,
    soundSpelling: soundSpelling(value.soundSpelling, af.text) };
}

/** Invalid presentation data is optional: it never changes the Engine's story path. */
export function createBilingualPresentationLookup(input: unknown): LanguagePairLookup | undefined {
  if (!object(input) || input.version !== 1 || !Array.isArray(input.pairs)) return undefined;
  const pairs = new Map<string, LanguagePair>();
  const duplicated = new Set<string>();
  for (const entry of input.pairs) {
    const pair = validatedPair(entry);
    if (!pair) continue;
    const key = JSON.stringify([pair.sceneId, pair.lineIndex]);
    if (pairs.has(key)) { pairs.delete(key); duplicated.add(key); }
    else if (!duplicated.has(key)) pairs.set(key, pair);
  }
  return (sceneId, lineIndex, currentText, currentAudioUrl) => {
    const pair = pairs.get(JSON.stringify([sceneId, lineIndex]));
    return pair && ((pair.en.text === currentText && pair.en.audioUrl === currentAudioUrl)
      || (pair.af.text === currentText && pair.af.audioUrl === currentAudioUrl)) ? pair : undefined;
  };
}
