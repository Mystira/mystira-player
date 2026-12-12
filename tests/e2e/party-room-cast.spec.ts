import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { parse } from 'yaml';

// The ghost must not stand over the sweets and cookies on the party table, the plugs in the socket, or a scene's tap
// targets, in the party-room scenes from the table to the party lights. Checked on the rendered character box in the
// built app. The rug's target runs across most of the floor, so every slot overlaps it; it is left out here.

type Scene = { id: string; objects?: { id: string; geometry?: { bounds?: number[] } }[] };
const story = parse(readFileSync(resolve(process.cwd(), 'content/manor/fire-door.story.yaml'), 'utf8')) as { scenes: Scene[] };
const bounds = (sceneId: string, objectId: string) => story.scenes.find((scene) => scene.id === sceneId)!.objects!.find((object) => object.id === objectId)!.geometry!.bounds!;
const table = { sweets: bounds('spot_table', 'sweets'), cookies: bounds('spot_table', 'cookies') };

type Rect = { x: number; y: number; w: number; h: number; label: string };
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The ghost's character box, the sweets and cookies boxes, and any tap targets on the picture, in stage pixels. */
async function cast(page: Page) {
  return page.evaluate(({ sweets, cookies }) => {
    const stage = document.querySelector<HTMLElement>('[aria-label="Story player"] img[src*="party-room"]')!.parentElement!;
    const S = stage.getBoundingClientRect();
    const W = stage.clientWidth, H = stage.clientHeight;
    const rect = (element: Element, label: string) => { const r = element.getBoundingClientRect(); return { label, x: r.left - S.left - stage.clientLeft, y: r.top - S.top - stage.clientTop, w: r.width, h: r.height }; };
    const fromBounds = (b: number[], label: string) => ({ label, x: b[0]! * W, y: b[1]! * H, w: b[2]! * W, h: b[3]! * H });
    const ghost = [...stage.querySelectorAll('button')].find((button) => button.getAttribute('aria-label')?.startsWith('The little ghost'));
    return {
      ghost: ghost ? rect(ghost, 'ghost') : undefined,
      keepVisible: [
        fromBounds(sweets, 'sweets'), fromBounds(cookies, 'cookies'),
        ...[...stage.querySelectorAll('img[src*="pieces/plugs-"]')].map((image) => rect(image, 'plugs')),
        ...[...stage.querySelectorAll('button[class*="hotspot"]')].map((button) => rect(button, button.getAttribute('aria-label')!)).filter((item) => item.label !== 'The rug'),
      ],
    };
  }, table);
}

async function expectGhostClear(page: Page, scene: string) {
  const heading = page.getByRole('region', { name: 'Story player' }).getByRole('heading', { level: 1 });
  await expect(heading).toHaveText(scene);
  const composite = page.locator('[aria-label="Story player"] img[src*="/mummys-party/layouts/"]');
  if (await composite.count()) {
    await expect(composite).toBeVisible();
    await expect.poll(() => composite.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1376);
    // In the selected demo plates the ghost and hazards are painted. A second cast or piece would duplicate them.
    await expect(page.locator('[aria-label="Story player"] button[class*="character"], [aria-label="Story player"] img[src*="/pieces/"]')).toHaveCount(0);
    return;
  }
  const { ghost, keepVisible } = await cast(page);
  expect(ghost, `${scene}: ghost on stage`).toBeDefined();
  for (const item of keepVisible) expect(overlaps(ghost!, item), `${scene}: ghost over ${item.label}`).toBe(false);
}

/**
 * Answers with the hazard (a picture target or a list option), then moves through its "What changes" scene,
 * and checks it.
 */
async function solve(page: Page, hazard: string, next: string) {
  await page.getByRole('button', { name: new RegExp(`^${hazard}( →)?$`) }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expectGhostClear(page, 'What changes');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Story player' }).getByRole('heading', { level: 1 })).toHaveText(next);
}

for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }]) {
  test(`${viewport.width}x${viewport.height}: the ghost leaves the sweets, the cookies, the plugs and each scene's targets visible from the table to the party lights`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/?story=mummys-party');
    await page.getByRole('button', { name: 'Start lesson' }).click();
    await page.getByRole('button', { name: 'Skip video' }).click();
    await expectGhostClear(page, 'The party table');
    await solve(page, 'The pumpkin lantern', 'The corner with the lamp');
    await expectGhostClear(page, 'The corner with the lamp');
    await solve(page, 'The lamp with the paper bats', 'The back door');
    await expectGhostClear(page, 'The back door');
    await solve(page, 'The armchair', 'The wall with the party lights');
    await expectGhostClear(page, 'The wall with the party lights');
    await solve(page, 'The socket', 'The room, made safe');
  });
}

// Zoe-path section 1: the dev server must serve each pinned JPG byte for byte (hash from the pinned manifest).
const zoeSection1 = ['zoe_s1_02', 'zoe_s2_03', 'zoe_s2_03_after', 'zoe_s2_04', 'zoe_s2_04_after', 'zoe_s2_05', 'zoe_s2_05_after', 'zoe_s2_06', 'zoe_s3_07_after', 'zoe_s3_08', 'zoe_s3_09', 'zoe_s3_10_after', 'zoe_end'];
// Max section: the 23 added here, alongside the six #91 already served. Listing both proves the earlier
// bytes did not change under this one, which a check of only the new files cannot show.
const maxSection = ['max_s1_01', 'max_s1_01_after', 'max_s1_02', 'max_s1_02_after', 'max_s1_03', 'max_s1_03_after', 'max_s1_04', 'max_s1_04_after', 'max_s1_05', 'max_s2_06', 'max_s2_06_after', 'max_s2_07', 'max_s2_07_after', 'max_s2_08', 'max_s2_08_after', 'max_s2_09', 'max_s2_09_after', 'max_s2_10', 'max_s3_11', 'max_s3_11_after', 'max_s3_12', 'max_s3_12_after', 'max_s3_13', 'max_s3_13_after', 'max_s3_14', 'max_s3_14_after', 'max_s3_15', 'max_s3_15_after', 'max_end'];

for (const [section, sceneIds] of [['Zoe section 1', zoeSection1], ['Max', maxSection]] as const) {
  test(`serves the ${section} plates with the pinned sha256`, async ({ request }) => {
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/mummys-party/layouts/manifest.json'), 'utf8')) as { plates: Record<string, { sha256: string }> };
    for (const sceneId of sceneIds) {
      const response = await request.get(`/mummys-party/layouts/${sceneId}.jpg`);
      expect(response.ok(), sceneId).toBe(true);
      expect(createHash('sha256').update(await response.body()).digest('hex').toUpperCase(), sceneId).toBe(manifest.plates[sceneId]!.sha256.toUpperCase());
    }
  });
}
