import { act, configure, getConfig } from '@testing-library/react';

// findBy* and waitFor resolve as soon as the DOM matches. React commits the DOM before it runs passive
// effects, so under CPU load a query can return while the new step's effects are still queued. Player's
// step effect calls stopMedia() and starts narration; when it runs after the test has already clicked,
// it cancels the explanation audio, clears a reveal, or replaces the narration clip the test inspects.
// Settling React after every async query makes "the element is there" mean "the step has finished
// arriving", which is what each test assumes. Reproduced as 5 of 24 failures under 6-way contention.
const { asyncWrapper } = getConfig();
configure({
  asyncWrapper: async (callback) => {
    const result = await asyncWrapper(callback);
    await act(async () => {});
    return result;
  },
});
