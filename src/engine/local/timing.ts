import type { Node } from '../../schema/node';
import { wordsFromLineTimings } from '../../schema/word-timings';

/** The Step line's timing shape, taken from the node schema. */
type LineTimings = NonNullable<Node['lines'][number]['wordTimings']>;
/** Timing items as authored; `charStart` and `charEnd` are accepted and ignored. */
type TimingItem = LineTimings[number] & { charStart?: number | null; charEnd?: number | null };

const UNRESOLVED_PLACEHOLDER = /\[c:[^\]]*\]/;

const present = (items: readonly TimingItem[] | null | undefined): items is readonly TimingItem[] => !!items?.length;

const sameItems = (a: readonly TimingItem[], b: readonly TimingItem[]) =>
  a.length === b.length && a.every((item, index) => item.word === b[index]!.word && item.startMs === b[index]!.startMs && item.endMs === b[index]!.endMs);

/**
 * Scene timing for the single narrator line that plays `media.audio`. Returns undefined (no highlight, line
 * and audio kept) unless the list is valid for the displayed text. Pure; Host adapters may reuse it.
 */
export function compileSceneTiming(input: {
  hasAuthoredLines: boolean;
  audioUrl: string | null | undefined;
  narrationTimestamps?: readonly TimingItem[] | null;
  mediaTimestamps?: readonly TimingItem[] | null;
  lineText: string;
}): LineTimings | undefined {
  if (input.hasAuthoredLines || !input.audioUrl) return undefined;
  const { narrationTimestamps, mediaTimestamps } = input;
  if (present(narrationTimestamps) && present(mediaTimestamps) && !sameItems(narrationTimestamps, mediaTimestamps)) return undefined;
  const source = present(narrationTimestamps) ? narrationTimestamps : present(mediaTimestamps) ? mediaTimestamps : undefined;
  if (!source || UNRESOLVED_PLACEHOLDER.test(input.lineText)) return undefined;
  const timings = source.map(({ word, startMs, endMs }) => ({ word, startMs, endMs }));
  return wordsFromLineTimings(input.lineText, timings) ? timings : undefined;
}
