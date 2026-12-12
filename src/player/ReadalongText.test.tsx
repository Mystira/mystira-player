import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ReadalongText } from './ReadalongText';

afterEach(cleanup);

it('highlights only the timed source span and leaves unverified text plain', () => {
  const words = [{ start: 6, end: 12, startMs: 100, endMs: 400 }];
  const view = render(<p><ReadalongText text="First second third" words={words} elapsedMs={200} readingClassName="reading" /></p>);
  expect(screen.getByText('second').className).toBe('reading');
  view.rerender(<p><ReadalongText text="First second third" words={words} /></p>);
  expect(view.container.querySelector('.reading')).toBeNull();
  expect(view.container.textContent).toBe('First second third');
});
