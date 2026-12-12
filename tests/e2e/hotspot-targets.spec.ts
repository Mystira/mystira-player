import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { parse } from 'yaml';
import { demoHitRects } from '../../src/app/mummysPartyDemoHitRects';

// Tap targets on the Fire Door's party-room scenes, in the built standalone app. Each target is at least the age
// minimum (48 px for 6-9) around its authored centre; when the full-size targets cannot all fit without
// overlapping, the scene shows the visible "Choose an object" list instead.

const MIN_TARGET = 48;
type Box = { x: number; y: number; w: number; h: number };
type Scene = { id: string; objects?: { id: string; label: string; geometry?: { bounds?: number[] } }[] };
const story = parse(readFileSync(resolve(process.cwd(), 'content/manor/fire-door.story.yaml'), 'utf8')) as { scenes: Scene[] };
const authored = (sceneId: string, label: string) => {
  const object = story.scenes.find((scene) => scene.id === sceneId)!.objects!.find((candidate) => candidate.label === label)!;
  const [x, y, w, h] = demoHitRects[sceneId]?.[object.id] ?? object.geometry!.bounds!;
  return { x: x!, y: y!, w: w!, h: h! };
};

/** The stage's inner size and every rendered tap target, in stage pixels; `list` is true when the choice list shows instead. */
async function targets(page: Page) {
  return page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>('[aria-label="Story player"] img[src*="/mummys-party/layouts/"], [aria-label="Story player"] img[src*="party-room"]')!.parentElement!;
    const S = stage.getBoundingClientRect();
    const boxes = [...stage.querySelectorAll<HTMLButtonElement>('button[class*="hotspot"]')].map((button) => {
      const r = button.getBoundingClientRect();
      return { label: button.getAttribute('aria-label')!, x: r.left - S.left - stage.clientLeft, y: r.top - S.top - stage.clientTop, w: r.width, h: r.height };
    });
    return { W: stage.clientWidth, H: stage.clientHeight, list: !!document.querySelector('[aria-label="Choose an object"]'), boxes };
  });
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Either the list shows, or every target is full size, keeps its authored centre and shares no area with another. */
function expectUsable(sceneId: string, layout: Awaited<ReturnType<typeof targets>>) {
  if (layout.list) { expect(layout.boxes).toHaveLength(0); return; }
  expect(layout.boxes.length).toBeGreaterThan(0);
  for (const box of layout.boxes) {
    expect(box.w, box.label).toBeGreaterThanOrEqual(MIN_TARGET - 0.5);
    expect(box.h, box.label).toBeGreaterThanOrEqual(MIN_TARGET - 0.5);
    const a = authored(sceneId, box.label);
    expect(Math.abs(box.x + box.w / 2 - (a.x + a.w / 2) * layout.W), `${box.label} centre x`).toBeLessThan(1);
    expect(Math.abs(box.y + box.h / 2 - (a.y + a.h / 2) * layout.H), `${box.label} centre y`).toBeLessThan(1);
  }
  for (let i = 0; i < layout.boxes.length; i++) {
    for (let j = i + 1; j < layout.boxes.length; j++) {
      // Half a pixel of slack for percentage rounding where two edges touch.
      const a = layout.boxes[i]!, b = layout.boxes[j]!;
      expect(overlaps({ x: a.x + 0.5, y: a.y + 0.5, w: a.w - 1, h: a.h - 1 }, b), `${a.label} x ${b.label}`).toBe(false);
    }
  }
}

/** Plays from the start to the back door, checking the table and corner scenes on the way; returns the table's layout. */
async function toBackDoor(page: Page) {
  const heading = page.getByRole('region', { name: 'Story player' }).getByRole('heading', { level: 1 });
  await page.goto('/?story=mummys-party');
  await page.getByRole('button', { name: 'Start lesson' }).click();
  await page.getByRole('button', { name: 'Skip video' }).click();
  await expect(heading).toHaveText('The party table');
  const table = await targets(page);
  expectUsable('spot_table', table);
  for (const [hazard, sceneId, next] of [['The pumpkin lantern', 'spot_corner', 'The corner with the lamp'], ['The lamp with the paper bats', 'spot_backdoor', 'The back door']] as const) {
    // A stage target is named by its label; a list option adds an arrow ("The pumpkin lantern →").
    await page.getByRole('button', { name: new RegExp(`^${hazard}( →)?$`) }).click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(heading).toHaveText('What changes');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(heading).toHaveText(next);
    expectUsable(sceneId, await targets(page));
  }
  return table;
}

/** The umbrella is a wrong answer in this practice scene, not the armchair's reveal. */
async function expectUmbrellaAnswer(page: Page) {
  await expect(page.getByText('Not yet. Try again.')).toBeVisible();
  await expect(page.getByText('The armchair is blocking the door!')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Story player' }).getByRole('heading', { level: 1 })).toHaveText('The back door');
}

test('laptop 1280x720 (the live failure size): the umbrella/sofa and sweets/cookies scenes use the list, and the former overlap no longer answers "sofa"', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const table = await toBackDoor(page);
  expect(table.list).toBe(true);
  const door = await targets(page);
  expect(door.list).toBe(true);
  // Where the old top-left-anchored 48 px umbrella target overlapped the sofa target, and the sofa took the tap.
  const brolly = authored('spot_backdoor', 'The umbrella stand'), sofa = authored('spot_backdoor', 'The armchair');
  const left = Math.max(brolly.x * door.W, sofa.x * door.W), right = Math.min(brolly.x * door.W + Math.max(brolly.w * door.W, MIN_TARGET), (sofa.x + sofa.w) * door.W);
  const top = Math.max(brolly.y * door.H, sofa.y * door.H), bottom = Math.min(brolly.y * door.H + Math.max(brolly.h * door.H, MIN_TARGET), (sofa.y + sofa.h) * door.H);
  expect(right - left).toBeGreaterThan(0);
  expect(bottom - top).toBeGreaterThan(0);
  const stage = await page.locator('[aria-label="Story player"] img[src*="/mummys-party/layouts/"], [aria-label="Story player"] img[src*="party-room"]').evaluate((img) => { const s = img.parentElement!; const r = s.getBoundingClientRect(); return { x: r.left + s.clientLeft, y: r.top + s.clientTop }; });
  await page.mouse.click(stage.x + (left + right) / 2, stage.y + (top + bottom) / 2);
  await expect(page.getByText('The armchair is blocking the door!')).toHaveCount(0);
  await page.getByRole('group', { name: 'Choose an object' }).getByRole('button', { name: 'The umbrella stand' }).click();
  await expectUmbrellaAnswer(page);
});

test('laptop 1920x1080: full-size targets fit, and a tap on the umbrella stand\'s lower edge, just above the sofa, gives the umbrella answer', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const table = await toBackDoor(page);
  expect(table.list).toBe(false);
  expect(table.boxes.map((box) => box.label)).toEqual(expect.arrayContaining(['The bowl of sweets', 'The spider cookies']));
  const door = await targets(page);
  expect(door.list).toBe(false);
  const umbrella = door.boxes.find((box) => box.label === 'The umbrella stand')!;
  const sofa = door.boxes.find((box) => box.label === 'The armchair')!;
  expect(umbrella.y + umbrella.h).toBeLessThanOrEqual(sofa.y + 0.5);
  const button = page.getByRole('button', { name: 'The umbrella stand' });
  const box = (await button.boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height - 2 };
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label'), point)).toBe('The umbrella stand');
  await page.mouse.click(point.x, point.y);
  await expectUmbrellaAnswer(page);
});

test('phone portrait 390x844: the party-room scenes use the list, and the umbrella option gives the umbrella answer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await toBackDoor(page)).list).toBe(true);
  expect((await targets(page)).list).toBe(true);
  await page.getByRole('group', { name: 'Choose an object' }).getByRole('button', { name: 'The umbrella stand' }).click();
  await expectUmbrellaAnswer(page);
});

test('phone landscape 844x390: targets are full size and clear of each other, or the list shows', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await toBackDoor(page);
  const door = await targets(page);
  expect(door.list).toBe(true);
  await page.getByRole('group', { name: 'Choose an object' }).getByRole('button', { name: 'The umbrella stand' }).click();
  await expectUmbrellaAnswer(page);
});
