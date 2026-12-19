import { expect, test, type Page } from '@playwright/test';
// Regression checks for the 2 December desktop review (PDF pp. 8–9) that the Player owns. Headless Chromium; this is not
// Yolandi's real-device acceptance and not the review's 16/16 desktop checklist.

async function open(page: Page) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?story=mummys-party');
}
const start = (page: Page) => page.locator('section').getByRole('button', { name: /^Start / });

test('characters with no reaction keep solid art, and every demo form field has a name', async ({ page }) => {
  await open(page);
  // Chrome's "A form field element should have an id or name attribute" issue.
  const unnamed = await page.locator('select:not([name]):not([id]), input:not([name]):not([id])').count();
  expect(unnamed).toBe(0);
  await page.getByRole('button', { name: 'Start lesson' }).click();
  await page.getByRole('button', { name: 'Skip video' }).click();
  await expect(page.getByRole('heading', { name: 'The party table' })).toBeVisible();
  const opacities = await page.locator('[class*="character"]').evaluateAll((elements) => elements.filter((element) => element.tagName === 'BUTTON').map((element) => ({ disabled: (element as HTMLButtonElement).disabled, opacity: getComputedStyle(element).opacity })));
  if (await page.locator('img[src*="/mummys-party/layouts/"]').count()) {
    // The selected composite paints the cast: the old character buttons would duplicate it.
    expect(opacities).toHaveLength(0);
    await expect(page.locator('img[src$="/mummys-party/layouts/spot_table.jpg"]')).toBeVisible();
  } else {
    expect(opacities.length).toBeGreaterThan(0);
    expect(opacities.some((item) => item.disabled)).toBe(true);
    expect(opacities.every((item) => item.opacity === '1')).toBe(true);
  }
});

test('sequence progress is announced but not shown on screen', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Sequence', exact: true }).click();
  await start(page).click();
  const sequence = page.getByRole('group', { name: 'Put the items in order' });
  await expect(sequence).toHaveCSS('box-sizing', 'border-box');
  await expect(sequence).toHaveCSS('max-width', 'none');
  const first = sequence.getByRole('list', { name: 'Remaining items' }).getByRole('button').first();
  await first.click();
  const status = page.getByRole('status').filter({ hasText: 'placed at position 1' });
  await expect(status).toHaveCount(1);
  const box = await status.boundingBox();
  expect(box && box.width <= 1 && box.height <= 1).toBe(true);
});

test('inspect progress is announced but not shown on screen', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Inspect', exact: true }).click();
  await start(page).click();
  const status = page.getByRole('status').filter({ hasText: /then choose Done|marked/ });
  await expect(status).toHaveCount(1);
  const box = await status.boundingBox();
  expect(box && box.width <= 1 && box.height <= 1).toBe(true);
});

test('the assessment entry starts with "Start assessment"', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: '2 · Assessment' }).click();
  await expect(start(page)).toHaveText('Start assessment');
  await page.getByRole('button', { name: '1 · Lesson' }).click();
  await expect(start(page)).toHaveText('Start lesson');
});
