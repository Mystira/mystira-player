import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
// Yolandi's screen-size rules (fire safety lesson page, "Player test, 2 December 2026"). Headless Chromium at
// representative sizes chosen for the test; the rules name no pixel sizes. Not real-device acceptance.

async function startLesson(page: Page) {
  await page.goto('/?story=mummys-party');
  await page.getByRole('button', { name: 'Start lesson' }).click();
  await page.getByRole('button', { name: 'Skip video' }).click();
  await expect(page.getByRole('heading', { name: 'The party table' })).toBeVisible();
}
const stage = (page: Page) => page.locator('[class*="_stage_"]').first();

test.describe('rule 1: the picture is letterboxed, never cropped', () => {
  for (const size of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
    test(`at ${size.width}x${size.height} the picture is contained in a 1376:768 stage`, async ({ page }) => {
      await page.setViewportSize(size);
      await startLesson(page);
      const picture = stage(page).locator('img[class*="media"]').first();
      await expect(picture).toBeVisible();
      expect(await picture.evaluate((element) => getComputedStyle(element).objectFit)).toBe('contain');
      const box = await stage(page).boundingBox();
      expect(box && Math.abs(box.width / box.height - 1376 / 768)).toBeLessThan(0.01);
    });
  }
});

test.describe('rule 3: the task stays outside the picture', () => {
  for (const size of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 844, height: 390 }, { width: 390, height: 664 }]) {
    test(`at ${size.width}x${size.height} the task sits below the stage`, async ({ page }) => {
      await page.setViewportSize(size);
      await startLesson(page);
      const task = page.locator('[class*="_task_"]').first();
      await expect(task).toBeVisible();
      expect(await stage(page).locator('[class*="_task_"]').count()).toBe(0);
      const [stageBox, taskBox] = [await stage(page).boundingBox(), await task.boundingBox()];
      expect(stageBox && taskBox && taskBox.y >= stageBox.y + stageBox.height - 1).toBe(true);
    });
  }
});

// Phones keep the object list in both orientations, and nothing asks the child to turn the phone: on the current
// party-table layout turning sideways does not bring picture taps (measured on PR #74), so no note promises them.
const phones = [
  { name: 'iPhone 13', portrait: { width: 390, height: 664 }, screen: { width: 390, height: 844 } },
  { name: 'iPhone SE', portrait: { width: 375, height: 667 }, screen: { width: 375, height: 667 } },
];
for (const phone of phones) {
  test.describe(`rules 4 and 5 on a touch phone (${phone.name} size)`, () => {
    test.use({ viewport: phone.portrait, screen: phone.screen, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    for (const [orientation, size] of [['portrait', phone.portrait], ['landscape', { width: phone.portrait.height, height: phone.portrait.width }]] as const) {
      test(`${orientation}: no rotate note, and the object list is usable`, async ({ page }) => {
        await page.setViewportSize(size);
        await startLesson(page);
        await expect(page.getByRole('note')).toHaveCount(0);
        const list = page.getByRole('group', { name: 'Choose an object' });
        await expect(list).toBeVisible();
        const options = list.getByRole('button');
        expect(await options.count()).toBeGreaterThan(1);
        for (const option of await options.all()) {
          await option.scrollIntoViewIfNeeded();
          await expect(option).toBeInViewport();
          const box = await option.boundingBox();
          expect(box && box.height >= 44 && box.width >= 44).toBe(true);
        }
        const axe = await new AxeBuilder({ page }).analyze();
        expect(axe.violations).toEqual([]);
      });
    }
  });
}

test('a narrow desktop window gets no rotate note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startLesson(page);
  await expect(page.getByRole('note')).toHaveCount(0);
});
