import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { shotsStep } from '../../src/schema/fixtures/staged-shots.fixture';

// Synthetic acceptance for staged-scenes task 5.1, run against the shipped element, which reports stage.shots@1.
// One case stands in for an older embedded Player: it removes stage.shots@1 from the exact capability list in the
// served, built JS response only. No repository source or production artifact is modified.
const HOST_URL = '/__e2e__/staged-shots.html';
// Anchor on the ordered capability prefix, not the whole generated array or its whitespace.
const SHOTS_IN_CAPABILITY_LIST = /(\[\s*["']stage\.picture@1["']\s*,\s*["']stage\.layers@1["']\s*,\s*["']stage\.cast@1["']\s*,\s*["']stage\.hotspots@1["']\s*,\s*["']audio\.clips@1["']\s*,\s*["']feedback\.lines@1["']\s*,\s*["']speakers\.bound@1["'])\s*,\s*["']stage\.shots@1["'](?=\s*[,\]])/g;
const player = (page: Page) => page.locator('mystira-player');
const copy = () => {
  const step = structuredClone(shotsStep);
  // The shared unit fixture's pale speaker colour has poor contrast on the light host theme.
  // This browser fixture uses a readable colour so axe checks measure staged-shot behavior.
  step.node.speakers[0]!.colour = '#55358f';
  return step;
};

function hostPage(step: unknown): string {
  const json = JSON.stringify(step).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Staged shots</title></head>
<body><main><h1>Synthetic staged shots</h1><mystira-player theme="mystira-light" music="host" locale="en" notes="off"></mystira-player></main>
<script type="application/json" id="step">${json}</script><script type="module">
  import '/mystira-player.js';
  const step = JSON.parse(document.getElementById('step').textContent);
  const element = document.querySelector('mystira-player');
  window.answers = [];
  // Read before start(), as a Host does before it projects its first Step.
  window.capabilitiesBeforeStart = { list: [...element.capabilities], frozen: Object.isFrozen(element.capabilities) };
  element.engine = {
    startSession: async () => step,
    resumeSession: async () => step,
    respond: async (_sessionId, submission) => { window.answers.push(submission.answer); return step; },
  };
  element.start({ activityId: 'synthetic-shots', players: [] });
  window.harnessReady = true;
</script></body></html>`;
}

async function open(page: Page, step: unknown, olderPlayer = false, failImages: string[] = []) {
  await page.route(`**${HOST_URL}`, (route) => route.fulfill({ contentType: 'text/html', body: hostPage(step) }));
  await page.route('https://assets.example/shots/*.png', (route) => {
    const name = route.request().url().split('/').at(-1)!;
    if (failImages.includes(name)) return route.abort();
    return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#89b3dc"/></svg>` });
  });
  if (olderPlayer) {
    await page.route('**/mystira-player.js', async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      const occurrences = [...body.matchAll(SHOTS_IN_CAPABILITY_LIST)].length;
      if (occurrences !== 1) throw new Error(`Older-Player capability list expected one exact bundle literal, found ${occurrences}`);
      await route.fulfill({ response, body: body.replace(SHOTS_IN_CAPABILITY_LIST, '$1') });
    });
  }
  await page.goto(HOST_URL);
  await page.waitForFunction(() => (window as unknown as { harnessReady?: boolean }).harnessReady === true);
}

async function axe(page: Page) {
  const result = await new AxeBuilder({ page }).include('mystira-player').analyze();
  expect(result.violations).toEqual([]);
}

async function lastShot(page: Page) {
  await player(page).getByRole('button', { name: 'Next picture' }).click();
  await player(page).getByRole('button', { name: 'Next picture' }).click();
}

test('an older Player that does not report stage.shots@1 still rejects a shot-bearing Step', async ({ page }) => {
  await open(page, copy(), true);
  const read = await page.evaluate(() => (window as unknown as { capabilitiesBeforeStart: { list: string[] } }).capabilitiesBeforeStart);
  expect(read.list).not.toContain('stage.shots@1');
  await expect(player(page).getByRole('alert')).toContainText('This part cannot be shown here yet');
  await expect(player(page).getByRole('button', { name: 'Next picture' })).toHaveCount(0);
  await axe(page);
});

test('the built element exposes a frozen capability list before start(): stage.shots@1, not stage.clock@1', async ({ page }) => {
  await open(page, copy());
  const read = await page.evaluate(() => (window as unknown as { capabilitiesBeforeStart: { list: string[]; frozen: boolean } }).capabilitiesBeforeStart);
  expect(read.frozen).toBe(true);
  expect(read.list).toContain('stage.shots@1');
  expect(read.list).not.toContain('stage.clock@1');
  await expect(player(page).getByRole('button', { name: 'Next picture' })).toBeVisible();
});test('one shot is immediately answerable, with no picture-advance control', async ({ page }) => {
  const step = copy();
  step.node.media.shots = [step.node.media.shots![2]!];
  await open(page, step);
  await expect(player(page).getByRole('img', { name: 'The pumpkin patch with three crooked signs' })).toBeVisible();
  await expect(player(page).getByRole('button', { name: 'Next picture' })).toHaveCount(0);
  await player(page).getByRole('button', { name: 'Left sign' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { answers: unknown[] }).answers)).toEqual([{ kind: 'hotspot', hotspotId: 'sign-ripe' }]);
  await axe(page);
});

test('several shots advance by child action; only the loaded last picture carries tap targets', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, copy());
  await expect(player(page).getByRole('img', { name: 'The gate of the old garden' })).toBeVisible();
  await expect(player(page).getByRole('button', { name: 'Left sign' })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { answers: unknown[] }).answers)).toEqual([]);
  await player(page).getByRole('button', { name: 'Next picture' }).click();
  await expect(player(page).getByRole('img', { name: 'A path between the pumpkins' })).toBeVisible();
  await expect(player(page).getByRole('button', { name: 'Left sign' })).toHaveCount(0);
  await player(page).getByRole('button', { name: 'Next picture' }).click();
  await expect(player(page).getByRole('img', { name: 'The pumpkin patch with three crooked signs' })).toBeVisible();
  await expect(player(page).getByRole('button', { name: 'Next picture' })).toHaveCount(0);
  await expect(player(page).locator('[data-tap-layer]')).toBeVisible();
  await expect(player(page).getByRole('button', { name: 'Left sign' })).toBeVisible();
  const alignment = await page.evaluate(() => {
    const root = document.querySelector('mystira-player')!.shadowRoot!;
    const image = root.querySelector<HTMLImageElement>('img[alt="The pumpkin patch with three crooked signs"]')!;
    const stage = image.parentElement!;
    const layer = root.querySelector<HTMLElement>('[data-tap-layer]')!;
    const inner = stage.getBoundingClientRect();
    const scale = Math.min(stage.clientWidth / image.naturalWidth, stage.clientHeight / image.naturalHeight);
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    const expected = { x: inner.left + stage.clientLeft + (stage.clientWidth - width) / 2, y: inner.top + stage.clientTop + (stage.clientHeight - height) / 2, width, height };
    const actual = layer.getBoundingClientRect();
    return { expected, actual: { x: actual.x, y: actual.y, width: actual.width, height: actual.height } };
  });
  for (const key of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(alignment.actual[key] - alignment.expected[key]), key).toBeLessThanOrEqual(1);
  await axe(page);
});

test('a failed shot layer is dropped while its picture and Next picture remain usable', async ({ page }) => {
  await open(page, copy(), false, ['mist.png']);
  await expect(player(page).getByRole('img', { name: 'The gate of the old garden' })).toBeVisible();
  await expect(player(page).getByRole('img', { name: 'Low mist' })).toHaveCount(0);
  await expect(player(page).getByRole('button', { name: 'Next picture' })).toBeEnabled();
  await axe(page);
});

test('a failed last picture uses the poster and the choice list, never taps over replacement art', async ({ page }) => {
  await open(page, copy(), false, ['patch.png']);
  await lastShot(page);
  await expect(player(page).getByRole('img', { name: 'The pumpkin patch' })).toBeVisible();
  await expect(player(page).locator('[data-tap-layer]')).toHaveCount(0);
  await expect(player(page).getByRole('group', { name: 'Choose an object' })).toBeVisible();
  await player(page).getByRole('group', { name: 'Choose an object' }).getByRole('button', { name: 'Middle sign' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { answers: unknown[] }).answers)).toEqual([{ kind: 'hotspot', hotspotId: 'sign-green' }]);
  await axe(page);
});

test('late picture load does not steal focus after the child moves to Back', async ({ page }) => {
  const step = copy();
  step.canGoBack = true;
  await open(page, step);
  let releasePicture: (() => void) | undefined;
  await page.route('https://assets.example/shots/patch.png', async (route) => {
    await new Promise<void>((resolve) => { releasePicture = resolve; });
    await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"/>' });
  });
  await lastShot(page);
  await expect(player(page).getByRole('group', { name: 'Choose an object' })).toBeVisible();
  await player(page).getByRole('button', { name: 'Back' }).focus();
  releasePicture?.();
  await expect(player(page).locator('[data-tap-layer]')).toBeVisible();
  await expect(player(page).getByRole('button', { name: 'Back' })).toBeFocused();
  await axe(page);
});

test('phone layout keeps a labelled keyboard path to the final-shot answer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, copy());
  await lastShot(page);
  const option = player(page).getByRole('button', { name: 'Middle sign' });
  await expect(option).toBeVisible();
  await option.focus();
  await expect(option).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => (window as unknown as { answers: unknown[] }).answers)).toEqual([{ kind: 'hotspot', hotspotId: 'sign-green' }]);
  await axe(page);
});

test('unsupported requirement and malformed staged Steps fail closed with accessible alerts', async ({ page }) => {
  const cases = [
    { name: 'unknown capability', mutate: (s: ReturnType<typeof copy>) => { s.presentation!.requires.push('stage.motion@1'); } },
    { name: 'duplicate shot id', mutate: (s: ReturnType<typeof copy>) => { s.node.media.shots![1]!.id = s.node.media.shots![0]!.id; } },
    { name: 'too many cast members', mutate: (s: ReturnType<typeof copy>) => { s.node.characters = Array.from({ length: 4 }, (_, i) => ({ id: `cast-${i}`, imageUrl: '/cast.png', alt: `Cast ${i}`, position: 'left' as const })); } },
    { name: 'region outside the picture', mutate: (s: ReturnType<typeof copy>) => { if (s.node.interaction.type === 'hotspots') s.node.interaction.spots[0]!.region = { shape: 'rect', x: 0.9, y: 0.9, w: 0.2, h: 0.2 }; } },
    { name: 'rejected media URL', mutate: (s: ReturnType<typeof copy>) => { s.node.media.shots![0]!.imageUrl = 'data:image/png;base64,AA=='; } },
  ];
  for (const { name, mutate } of cases) {
    await test.step(name, async () => {
      const s = copy(); mutate(s);
      await open(page, s);
      await expect(player(page).getByRole('alert')).toContainText('This part cannot be shown here yet');
      await expect(player(page).getByRole('button', { name: 'Next picture' })).toHaveCount(0);
      await axe(page);
      await page.unrouteAll({ behavior: 'wait' });
    });
  }
});
