import { useRef, useState, type KeyboardEvent } from 'react';
import type { TimedWord } from '../schema/word-timings';
export { wordsFromLineTimings } from '../schema/word-timings';
export type { TimedWord };

/** A timed word may end this long after the clip's reported duration (decoder rounding). */
const END_TOLERANCE_MS = 100;

/**
 * Timing is only shown when it fits the clip actually playing. Timing that runs past the end of the clip,
 * or that finishes before half of it, was made for a different or re-recorded clip, so the highlight is
 * suppressed rather than drifting. When the duration is not yet known the host's verified flag stands.
 */
export function timingFitsClip(words: TimedWord[] | undefined, durationMs: number | undefined): boolean {
  if (!words?.length) return false;
  if (durationMs === undefined || !Number.isFinite(durationMs) || durationMs <= 0) return true;
  const last = words[words.length - 1]!.endMs;
  return last <= durationMs + END_TOLERANCE_MS && last >= durationMs / 2;
}

type Props = {
  text: string;
  words?: TimedWord[];
  elapsedMs?: number;
  durationMs?: number;
  readingClassName?: string;
  /** Called with a word's `startMs` when it is activated. Omit to leave the line as plain, non-interactive text. */
  onSeek?: (startMs: number) => void;
  /** Class for the word buttons, so the host can style them as inline text. */
  wordClassName?: string;
};

type Placed = TimedWord & { start: number; end: number };

export function ReadalongText({ text, words, elapsedMs, durationMs, readingClassName, onSeek, wordClassName }: Props) {
  const usable = timingFitsClip(words, durationMs) ? words : undefined;
  const active = elapsedMs === undefined ? undefined : usable?.find((word) => elapsedMs >= word.startMs && elapsedMs <= word.endMs);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // The tab stop is remembered per line text, so a new line starts again from its active or first word.
  const [roving, setRoving] = useState<{ text: string; index: number }>();

  if (onSeek && usable) {
    const placed = usable.filter((word): word is Placed => word.start !== undefined && word.end !== undefined);
    if (placed.length) {
      const activeIndex = active ? placed.indexOf(active as Placed) : -1;
      const stop = roving?.text === text && roving.index < placed.length ? roving.index : activeIndex >= 0 ? activeIndex : 0;
      const move = (to: number) => { setRoving({ text, index: to }); buttons.current[to]?.focus(); };
      const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number, word: Placed) => {
        if (event.key === 'ArrowRight' && index < placed.length - 1) { event.preventDefault(); move(index + 1); }
        else if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); move(index - 1); }
        else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSeek(word.startMs); }
      };
      const parts: React.ReactNode[] = [];
      let cursor = 0;
      placed.forEach((word, index) => {
        if (word.start < cursor) return;
        if (word.start > cursor) parts.push(text.slice(cursor, word.start));
        const classes = [wordClassName, word === active ? readingClassName : undefined].filter(Boolean).join(' ') || undefined;
        parts.push(<button key={`${index}:${word.start}`} ref={(element) => { buttons.current[index] = element; }} type="button" className={classes}
          tabIndex={index === stop ? 0 : -1} onFocus={() => setRoving({ text, index })}
          onKeyDown={(event) => onKeyDown(event, index, word)}
          // Space activates on key-up in browsers; cancel it so it does not seek twice or scroll.
          onKeyUp={(event) => { if (event.key === ' ') event.preventDefault(); }}
          onClick={() => onSeek(word.startMs)}>{text.slice(word.start, word.end)}</button>);
        cursor = word.end;
      });
      if (cursor < text.length) parts.push(text.slice(cursor));
      return <>{parts}</>;
    }
  }

  if (!active || active.start === undefined || active.end === undefined) return <>{text}</>;
  return <>{text.slice(0, active.start)}<span className={readingClassName}>{text.slice(active.start, active.end)}</span>{text.slice(active.end)}</>;
}