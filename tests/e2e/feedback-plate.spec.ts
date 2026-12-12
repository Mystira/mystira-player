import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Answer feedback, wrong and right, never covers the picture (Yolandi, 2 December, screen-size rule 3). It sits in one
// live region directly under the picture at every size, and the picture, its tap targets or the list stay on screen.
// Headless Chromium at sizes chosen for the test; not real-device acceptance.

type Rect = { left: number; top: number; right: number; bottom: number };
const rect = (locator: Locator) => locator.evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; });
const inViewport = (r: Rect, page: Page) => r.top >= 0 && r.bottom <= (page.viewportSize()?.height ?? 0);
const visibleIn = (r: Rect, page: Page) => r.bottom > 0 && r.top < (page.viewportSize()?.height ?? 0);
const stageOf = (page: Page) => page.locator('[aria-label="Story player"] img[src*="/mummys-party/layouts/"], [aria-label="Story player"] img[src*="party-room"]').first().locator('..');
const region = (page: Page) => page.locator('[data-answer-feedback]');
const text = (page: Page) => region(page).locator(':scope > *').first();

async function openPartyTable(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await page.goto('/?story=mummys-party');
  await page.getByRole('button', { name: 'Start lesson' }).click();
  await page.getByRole('button', { name: 'Skip video' }).click();
  await expect(page.getByRole('region', { name: 'Story player' }).getByRole('heading', { level: 1 })).toHaveText('The party table');
  await page.waitForLoadState('networkidle');
  await page.evaluate(async () => { await Promise.all([...document.images].map((img) => img.decode().catch(() => undefined))); });
}

test('1920x1080: a wrong picture tap is answered under the picture, with the picture and its tap targets still on screen', async ({ page }) => {
  await openPartyTable(page, { width: 1920, height: 1080 });
  await expect(region(page)).toHaveAttribute('role', 'status');
  await expect(region(page)).toHaveText('');
  const sweets = page.getByRole('button', { name: 'The bowl of sweets', exact: true });
  await sweets.click();
  await expect(text(page)).toHaveText('Not yet. Try again.');
  const box = await rect(text(page));
  const stage = await rect(stageOf(page));
  expect(box.top).toBeGreaterThanOrEqual(stage.bottom - 1);
  expect(inViewport(box, page)).toBe(true);
  expect(visibleIn(stage, page)).toBe(true);
  expect(visibleIn(await rect(sweets), page)).toBe(true);
  expect(await page.getByRole('status').count()).toBe(1);
});

test('1920x1080: the right answer\'s reveal uses the same region under the picture, and the picked object stays visible', async ({ page }) => {
  await openPartyTable(page, { width: 1920, height: 1080 });
  const live = await region(page).elementHandle();
  await page.getByRole('button', { name: 'The bowl of sweets', exact: true }).click();
  const lantern = page.getByRole('button', { name: /pumpkin lantern/i }).first();
  const picked = await rect(lantern);
  await lantern.click();
  await expect(text(page)).toContainText('A real candle!');
  expect(await live!.evaluate((el) => el.isConnected)).toBe(true);
  expect(await region(page).evaluate((el, old) => el === old, live)).toBe(true);
  const box = await rect(text(page));
  const stage = await rect(stageOf(page));
  expect(box.top).toBeGreaterThanOrEqual(stage.bottom - 1);
  // Nothing is drawn over the picked object's place on the picture.
  const covering = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-answer-feedback]') !== null, { x: (picked.left + picked.right) / 2, y: (picked.top + picked.bottom) / 2 });
  expect(covering).toBe(false);
  expect(inViewport(box, page)).toBe(true);
});

// The smaller sizes measure the shown feedback by its text, not by the region's test hook, so each check judges the
// layout itself: the feedback is under the picture and on screen, and what the child taps (picture targets or the list)
// is still visible.
const shown = (page: Page, line: string) => page.getByText(line, { exact: true });
const targetsOnPicture = (page: Page) => stageOf(page).locator('button[class*="hotspot"]');

async function nextScene(page: Page, title: string) {
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await expect(next).toBeEnabled({ timeout: 30_000 });
  await next.click();
  await expect(page.getByRole('region', { name: 'Story player' }).getByRole('heading', { level: 1 })).toHaveText(title);
}

test('1280x720: a wrong tap on the picture (the lamp corner keeps picture targets) is answered under the picture, with the targets on screen', async ({ page }) => {
  await openPartyTable(page, { width: 1280, height: 720 });
  await page.getByRole('group', { name: 'Choose an object' }).getByRole('button', { name: /pumpkin lantern/i }).click();
  await nextScene(page, 'What changes');
  await nextScene(page, 'The corner with the lamp');
  const targets = targetsOnPicture(page);
  expect(await targets.count()).toBeGreaterThan(1);
  const wrong = targets.filter({ hasNotText: /lamp/i }).first();
  await wrong.click();
  const feedback = shown(page, 'Not yet. Try again.');
  await expect(feedback).toBeVisible();
  const box = await rect(feedback);
  const stage = await rect(page.locator('[aria-label="Story player"] [class*="_stage_"]').first());
  expect(box.top, 'feedback below the picture').toBeGreaterThanOrEqual(stage.bottom - 1);
  expect(inViewport(box, page), 'feedback on screen').toBe(true);
  for (const target of await targets.all()) expect(visibleIn(await rect(target), page), `${await target.getAttribute('aria-label')} visible`).toBe(true);
});

test('1280x720: a list answer is answered under the picture, with the picture and the list option on screen', async ({ page }) => {
  await openPartyTable(page, { width: 1280, height: 720 });
  const list = page.getByRole('group', { name: 'Choose an object' });
  await list.getByRole('button', { name: /^The bowl of sweets/ }).click();
  const feedback = shown(page, 'Not yet. Try again.');
  await expect(feedback).toBeVisible();
  const box = await rect(feedback);
  const stage = await rect(stageOf(page));
  expect(box.top).toBeGreaterThanOrEqual(stage.bottom - 1);
  expect(inViewport(box, page)).toBe(true);
  expect(visibleIn(stage, page)).toBe(true);
  const second = list.getByRole('button', { name: /^The spider cookies/ });
  await second.click();
  const status = page.getByRole('status').filter({ hasText: /\S/ }).first();
  await expect(status).toBeVisible();
  expect(inViewport(await rect(status), page), 'second feedback on screen').toBe(true);
  expect(inViewport(await rect(second), page)).toBe(true);
});

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`${viewport.width}x${viewport.height}: on a phone size the feedback goes directly under the picture, above the prompt and the list, with the list on screen`, async ({ page }) => {
    await openPartyTable(page, viewport);
    const list = page.getByRole('group', { name: 'Choose an object' });
    const option = list.getByRole('button', { name: /^The bowl of sweets/ });
    await option.click();
    const feedback = shown(page, 'Not yet. Try again.');
    await expect(feedback).toBeVisible();
    const box = await rect(feedback);
    const stage = await rect(stageOf(page));
    const prompt = await rect(page.getByText('Find the hazard on the table. Tap it.'));
    const firstOption = await rect(list.getByRole('button').first());
    expect(box.top).toBeGreaterThanOrEqual(stage.bottom - 1);
    expect(box.bottom).toBeLessThanOrEqual(prompt.top + 1);
    expect(box.bottom).toBeLessThanOrEqual(firstOption.top + 1);
    expect(inViewport(box, page)).toBe(true);
    expect(visibleIn(await rect(option), page), 'the option just tapped is still visible').toBe(true);
  });
}
test('axe finds no violations with wrong feedback and with the right answer\'s reveal shown', async ({ page }) => {
  await openPartyTable(page, { width: 1920, height: 1080 });
  await page.getByRole('button', { name: 'The bowl of sweets', exact: true }).click();
  await expect(text(page)).toHaveText('Not yet. Try again.');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: /pumpkin lantern/i }).first().click();
  await expect(text(page)).toContainText('A real candle!');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('crossing the phone breakpoint with feedback showing keeps the same live region under the picture', async ({ page }) => {
  await openPartyTable(page, { width: 1920, height: 1080 });
  await page.getByRole('button', { name: 'The bowl of sweets', exact: true }).click();
  await expect(text(page)).toHaveText('Not yet. Try again.');
  const live = await region(page).elementHandle();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('group', { name: 'Choose an object' })).toBeVisible();
  expect(await live!.evaluate((el) => el.isConnected)).toBe(true);
  expect(await region(page).evaluate((el, old) => el === old, live)).toBe(true);
  const box = await rect(text(page));
  expect(box.top).toBeGreaterThanOrEqual((await rect(stageOf(page))).bottom - 1);
});
