import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
// Second-wrong-try teaching step (Fire Door Q1 slice), built element, agreed synthetic fixture, headless Chromium.
const fixture = JSON.parse(readFileSync(new URL('../../src/schema/fixtures/feedback-steps.v1.proposed.json', import.meta.url), 'utf8')) as { steps: { case: string; step: Record<string, unknown> }[] };
const step = (prefix: string) => structuredClone(fixture.steps.find((item) => item.case.startsWith(prefix))!.step);
const URL_ = '/__e2e__/teaching-step.html';
function page_(first: unknown, afterAnswer: unknown): string {
  const json = JSON.stringify({ first, afterAnswer }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Teaching step harness</title></head>
<body><main><h1>Teaching step harness</h1><mystira-player theme="mystira-light" music="host" locale="en" notes="off"></mystira-player></main>
<script type="application/json" id="steps">${json}</script>
<script type="module">
  import '/mystira-player.js';
  const { first, afterAnswer } = JSON.parse(document.getElementById('steps').textContent);
  const player = document.querySelector('mystira-player');
  window.answers = [];
  player.engine = { startSession: async () => first, resumeSession: async () => first, respond: async (_id, submission) => { window.answers.push(submission.answer); return afterAnswer; } };
  player.start({ activityId: 'synthetic', players: [] });
  window.harnessReady = true;
</script></body></html>`;
}
async function open(page: Page) {
  await page.route(`**${URL_}`, (route) => route.fulfill({ contentType: 'text/html', body: page_(step('check: second wrong'), step('result:')) }));
  await page.goto(URL_);
  await page.waitForFunction(() => (window as unknown as { harnessReady?: boolean }).harnessReady === true);
}
const player = (page: Page) => page.locator('mystira-player');
for (const size of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  test(`teaching step ${size.width}x${size.height}: the line shows with Next only, reachable by keyboard, inside the screen`, async ({ page }) => {
    await page.setViewportSize(size);
    await open(page);
    await expect(player(page).getByText('Move paper away from heat because it can catch fire.', { exact: true })).toBeVisible();
    const next = player(page).getByRole('button', { name: 'Next', exact: true });
    await expect(next).toBeVisible();
    for (const name of ['The jar', 'Paper', 'That\'s my answer']) await expect(player(page).getByRole('button', { name })).toHaveCount(0);
    await expect(player(page).getByRole('radio')).toHaveCount(0);
    const box = (await next.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    await next.focus();
    await expect(next).toBeFocused();
    const axe = await new AxeBuilder({ page }).include('mystira-player').analyze();
    expect(axe.violations).toEqual([]);
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => (window as unknown as { answers: unknown[] }).answers)).toEqual([{ kind: 'continue' }]);
  });
}