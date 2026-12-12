import { cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { ReadalongText, wordsFromLineTimings } from './ReadalongText';

afterEach(cleanup);

/** A line of distinct lower-case words with a valid timing list: increasing, positive length, a gap between words. */
const lineWithTimings = fc
  .array(fc.record({ word: fc.stringMatching(/^[a-z]{1,8}$/), duration: fc.integer({ min: 1, max: 500 }), gap: fc.integer({ min: 1, max: 300 }) }), { minLength: 1, maxLength: 6 })
  .map((items) => {
    let at = 0;
    const timings = items.map((item) => {
      const startMs = at + item.gap;
      at = startMs + item.duration;
      return { word: item.word, startMs, endMs: at };
    });
    return { text: items.map((item) => item.word).join(' '), timings, lastEnd: at };
  });

describe('clock and highlight', () => {
  // Feature: read-to-me-pilot, Property 4: Active word is a function of currentTime
  // Validates: Requirements 3.1, 3.3
  it('highlights only the word whose range contains currentTime, and equal inputs give equal output', () => {
    fc.assert(fc.property(lineWithTimings, fc.integer({ min: -100, max: 2500 }), ({ text, timings, lastEnd }, rawTime) => {
      const elapsedMs = Math.min(rawTime, lastEnd + 200);
      // An exact end time is the shared boundary of the range; keep to the unambiguous interior and exterior.
      fc.pre(!timings.some((timing) => timing.endMs === elapsedMs));
      const words = wordsFromLineTimings(text, timings);
      const markup = () => {
        const view = render(<p><ReadalongText text={text} words={words} elapsedMs={elapsedMs} readingClassName="reading" /></p>);
        const html = view.container.innerHTML;
        const highlighted = view.container.querySelector('.reading')?.textContent;
        const shown = view.container.textContent;
        view.unmount();
        return { html, highlighted, shown };
      };
      const inRange = timings.find((timing) => elapsedMs >= timing.startMs && elapsedMs < timing.endMs);
      const first = markup();
      const second = markup();
      expect(first.highlighted).toBe(inRange?.word);
      expect(first.shown).toBe(text);
      expect(second).toEqual(first);
    }), { numRuns: 100 });
  });
});
