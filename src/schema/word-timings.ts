export type TimedWord = { start?: number; end?: number; startMs: number; endMs: number };

const wordCharacter = (character: string | undefined) => character !== undefined && /[\p{L}\p{N}]/u.test(character);

/** Finds `word` at or after `from` without splitting a longer word: 'a' must not match inside 'start'. */
function wholeWordIndex(text: string, word: string, from: number): number {
  for (let index = text.indexOf(word, from); index >= 0; index = text.indexOf(word, index + 1)) {
    const splitsBefore = wordCharacter(word[0]) && wordCharacter(text[index - 1]);
    const splitsAfter = wordCharacter(word[word.length - 1]) && wordCharacter(text[index + word.length]);
    if (!splitsBefore && !splitsAfter) return index;
  }
  return -1;
}

/**
 * Maps a Step line's wordTimings onto exact text offsets, in order. Any word that cannot be found after
 * the previous one, or any timing that goes backwards, rejects the whole line: no approximate highlight.
 * Pure and shared by the renderer and the LocalEngine compiler.
 */
export function wordsFromLineTimings(text: string, timings: { word: string; startMs: number; endMs: number }[] | undefined): TimedWord[] | undefined {
  if (!timings?.length) return undefined;
  let cursor = 0;
  let previousEnd = 0;
  const result: TimedWord[] = [];
  for (const timing of timings) {
    const word = timing.word.trim();
    const start = word ? wholeWordIndex(text, word, cursor) : -1;
    if (start < 0 || !Number.isFinite(timing.startMs) || !Number.isFinite(timing.endMs)
      || timing.startMs < previousEnd || timing.endMs <= timing.startMs) return undefined;
    cursor = start + word.length;
    previousEnd = timing.endMs;
    result.push({ start, end: cursor, startMs: timing.startMs, endMs: timing.endMs });
  }
  return result;
}
