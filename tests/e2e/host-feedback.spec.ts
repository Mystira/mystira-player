import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
// Host-backed presentation in the built element (staged scenes requirement 13), with the agreed synthetic fixture.
// Headless Chromium; not Fire Door content and not real-device acceptance.
const fixture = JSON.parse(readFileSync(new URL('../../src/schema/fixtures/feedback-steps.v1.proposed.json', import.meta.url), 'utf8')) as { steps: { case: string; step: Record<string, unknown> }[] };
const step = (prefix: string) => structuredClone(fixture.steps.find((item) => item.case.startsWith(prefix))!.step);
const HOST_URL = '/__e2e__/host-feedback.html';

function hostPage(first: unknown, afterAnswer: unknown): string {
  const json = JSON.stringify({ first, afterAnswer }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Host feedback harness</title></head>
<body><main><h1>Host feedback harness</h1><mystira-player theme="mystira-light" music="host" locale="en" notes="off"></mystira-player></main>
<script type="application/json" id="steps">${json}</script>
<script type="module">
  import '/mystira-player.js';
  const { first, afterAnswer } = JSON.parse(document.getElementById('steps').textContent);
  const player = document.querySelector('mystira-player');
  window.answers = [];
  window.errors = [];
  document.addEventListener('mp-error', (event) => window.errors.push(event.detail));
  player.engine = { startSession: async () => first, resumeSession: async () => first, respond: async (_id, submission) => { window.answers.push(submission.answer); return afterAnswer; } };
  player.start({ activityId: 'synthetic', players: [] });
  window.harnessReady = true;
</script></body></html>`;
}

async function open(page: Page, first: unknown, afterAnswer: unknown) {
  await page.route(`**${HOST_URL}`, (route) => route.fulfill({ contentType: 'text/html', body: hostPage(first, afterAnswer) }));
  await page.goto(HOST_URL);
  await page.waitForFunction(() => (window as unknown as { harnessReady?: boolean }).harnessReady === true);
}
const player = (page: Page) => page.locator('mystira-player');

test('a wrong try returns Host feedback in the speaker box, with both speakers and the question still answerable', async ({ page }) => {
  await open(page, step('practice: first'), step('practice: wrong try'));
  await expect(player(page).getByText('Ghost:')).toBeVisible();
  await player(page).getByRole('button', { name: 'The jar' }).click();
  await expect(player(page).getByText('A jar is safe.', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { answers: unknown[] }).answers)).toEqual([{ kind: 'choice', choiceId: 'jar' }]);
  await player(page).getByRole('button', { name: 'Next sentence' }).click();
  await expect(player(page).getByText('Look near the heat.', { exact: true })).toBeVisible();
  await expect(player(page).getByText('Caller', { exact: true })).toBeVisible();
  await expect(player(page).getByRole('button', { name: 'The jar' })).toBeEnabled();
  const axe = await new AxeBuilder({ page }).include('mystira-player').analyze();
  expect(axe.violations).toEqual([]);
});

test('an unknown required capability shows the unsupported state and nothing to answer', async ({ page }) => {
  const unsupported = step('practice: first');
  unsupported.presentation = { requires: ['speakers.bound@1', 'stage.clock@1'] };
  await open(page, unsupported, unsupported);
  await expect(player(page).getByRole('alert')).toContainText('This part cannot be shown here yet');
  await expect(player(page).getByRole('button', { name: 'The jar' })).toHaveCount(0);
  const axe = await new AxeBuilder({ page }).include('mystira-player').analyze();
  expect(axe.violations).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { answers: unknown[] }).answers)).toEqual([]);
});
