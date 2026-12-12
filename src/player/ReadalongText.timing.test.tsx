import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReadalongText, timingFitsClip, wordsFromLineTimings } from './ReadalongText';

afterEach(cleanup);
const words = [{ start: 0, end: 5, startMs: 0, endMs: 400 }, { start: 6, end: 12, startMs: 450, endMs: 1000 }];

describe('timingFitsClip', () => {
  it('accepts timing that ends inside the clip, within the 100 ms decoder tolerance', () => {
    expect(timingFitsClip(words, 1000)).toBe(true);
    expect(timingFitsClip(words, 920)).toBe(true);
  });
  it('rejects timing that runs past the end of the clip', () => {
    expect(timingFitsClip(words, 850)).toBe(false);
  });
  it('rejects timing that ends before half of the clip', () => {
    expect(timingFitsClip(words, 2500)).toBe(false);
  });
  it('trusts verified timing while the duration is still unknown, and refuses empty timing', () => {
    expect(timingFitsClip(words, undefined)).toBe(true);
    expect(timingFitsClip(words, Number.NaN)).toBe(true);
    expect(timingFitsClip([], 1000)).toBe(false);
    expect(timingFitsClip(undefined, 1000)).toBe(false);
  });
});

describe('wordsFromLineTimings', () => {
  it('maps Step word timings onto exact offsets in order, including repeated words', () => {
    expect(wordsFromLineTimings('Fire, fire!', [
      { word: 'Fire,', startMs: 0, endMs: 300 },
      { word: 'fire!', startMs: 350, endMs: 700 },
    ])).toEqual([{ start: 0, end: 5, startMs: 0, endMs: 300 }, { start: 6, end: 11, startMs: 350, endMs: 700 }]);
  });
  it('rejects the whole line when a word is missing or out of order', () => {
    expect(wordsFromLineTimings('Fire, fire!', [{ word: 'water', startMs: 0, endMs: 300 }])).toBeUndefined();
    expect(wordsFromLineTimings('one two', [{ word: 'two', startMs: 0, endMs: 300 }, { word: 'one', startMs: 350, endMs: 700 }])).toBeUndefined();
  });
  it('matches whole words only, so a short word never lands inside a longer one', () => {
    expect(wordsFromLineTimings('start a fire', [{ word: 'a', startMs: 0, endMs: 100 }])).toEqual([{ start: 6, end: 7, startMs: 0, endMs: 100 }]);
    expect(wordsFromLineTimings("'n Brand", [{ word: "'n", startMs: 0, endMs: 100 }, { word: 'Brand', startMs: 150, endMs: 600 }])?.map((word) => word.start)).toEqual([0, 3]);
    expect(wordsFromLineTimings('fire, fire!', [{ word: 'fire', startMs: 0, endMs: 300 }])).toEqual([{ start: 0, end: 4, startMs: 0, endMs: 300 }]);
  });
  it('rejects timings that go backwards or have no length', () => {
    expect(wordsFromLineTimings('one two', [{ word: 'one', startMs: 500, endMs: 800 }, { word: 'two', startMs: 100, endMs: 300 }])).toBeUndefined();
    expect(wordsFromLineTimings('one', [{ word: 'one', startMs: 300, endMs: 300 }])).toBeUndefined();
    expect(wordsFromLineTimings('one', undefined)).toBeUndefined();
  });
});

it('shows no highlight when the timing does not fit the playing clip', () => {
  const view = render(<p><ReadalongText text="First second" words={words} elapsedMs={600} durationMs={1000} readingClassName="reading" /></p>);
  expect(view.container.querySelector('.reading')?.textContent).toBe('second');
  view.rerender(<p><ReadalongText text="First second" words={words} elapsedMs={600} durationMs={400} readingClassName="reading" /></p>);
  expect(view.container.querySelector('.reading')).toBeNull();
  expect(view.container.textContent).toBe('First second');
});
