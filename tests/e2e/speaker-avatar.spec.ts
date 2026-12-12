import { expect, test, type Page } from '@playwright/test';
// Yolandi's desktop run, P6 (scene 7, "What changes"): the speaker box showed the mummy's picture under "The little
// ghost" while the ghost's picture was still loading (P6-mummy-desktop-1.png). This holds every request for the ghost's
// picture, so it has not loaded when the line passes from the mummy to the ghost, and compares the pixels in the speaker
// picture's place with the mummy's. Headless Chromium; browser evidence, not device acceptance.

const avatar = '[aria-label="Story player"] [class*="_dialogue_"] [class*="_speaker_"] img';
const heading = (page: Page) => page.getByRole('region', { name: 'Story player' }).getByRole('heading', { level: 1 });

async function solve(page: Page, scene: string, hazard: string) {
  await expect(heading(page)).toHaveText(scene);
  await page.getByRole('button', { name: new RegExp(`^${hazard}( →)?$`) }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(heading(page)).toHaveText('What changes');
}

test('the speaker box never shows the previous speaker\'s picture while the next one loads', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/mummys-party/characters/ghost.png', async (route) => { await held; await route.continue(); });

  await page.goto('/?story=mummys-party');
  await page.getByRole('button', { name: 'Start lesson' }).click();
  await page.getByRole('button', { name: 'Skip video' }).click();
  await solve(page, 'The party table', 'The pumpkin lantern');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await solve(page, 'The corner with the lamp', 'The lamp with the paper bats');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await solve(page, 'The back door', 'The armchair');

  // P6: the mummy speaks first, with his own picture loaded.
  const speaker = page.locator('[aria-label="Story player"] [class*="_dialogue_"] [class*="_speaker_"]');
  await expect(speaker).toContainText('Mummy');
  await expect.poll(() => page.locator(avatar).evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  // The picture's own pixels, wherever the box is (it moves on the page when the line changes).
  const mummy = await page.locator(avatar).screenshot();

  // The line passes to the ghost (Next sentence, or narration moving on by itself) while her picture is held.
  await page.getByRole('button', { name: 'Next sentence' }).click({ timeout: 3000 }).catch(() => undefined);
  await expect(speaker).toContainText('The little ghost');
  await expect(page.locator(avatar)).toHaveAttribute('src', /ghost\.png$/);
  const loading = await page.locator(avatar).screenshot();
  expect(loading.equals(mummy), 'the mummy\'s picture is still painted under the ghost\'s name').toBe(false);

  // Once it loads, the ghost's own picture shows.
  release();
  await expect.poll(() => page.locator(avatar).evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  const ghost = await page.locator(avatar).screenshot();
  expect(ghost.equals(mummy)).toBe(false);
});
