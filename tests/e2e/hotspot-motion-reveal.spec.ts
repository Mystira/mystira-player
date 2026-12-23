import { expect, test, type Page, type Route } from '@playwright/test';

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="darkgreen"/></svg>';
const url = '/__e2e__/motion-harness.html';
const clue = 'A small clue was underneath.';
const fulfill = (route: Route) => route.fulfill({ contentType: 'image/svg+xml', body: svg });

async function openHarness(page: Page) {
  const step = { sessionId: 'motion-demo', version: 'v1', ageGroupId: '6-9', players: [],
    presentation: { requires: ['hotspots.motion-reveal@1'] },
    node: { type: 'scene', id: 'lid-scene', media: { imageUrl: '/__e2e__/motion-base.svg', alt: 'Closed box' },
      title: 'A box', characters: [], speakers: [], lines: [], overlays: [],
      interaction: { type: 'hotspots', local: { correctId: 'lid' }, spots: [
        { id: 'lid', label: 'Lift the lid', region: { shape: 'rect', x: .25, y: .42, w: .22, h: .2 },
          reveal: { text: clue, motion: { imageUrl: '/__e2e__/motion-cover.svg', from: { x: .25, y: .42 },
            to: { x: .25, y: .16 }, width: .22, height: .2, durationMs: 900 } } },
        { id: 'side', label: 'Touch the side', region: { shape: 'rect', x: .62, y: .42, w: .22, h: .2 } },
      ] } } };
  await page.route('**' + url, route => route.fulfill({ contentType: 'text/html', body:
    '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<mystira-player></mystira-player><script type="module">' +
    "import { BlazorInteropEngine } from '/mystira-player.js';" +
    'const step = ' + JSON.stringify(step) + '; const player = document.querySelector("mystira-player"); window.answers = [];' +
    'player.engine = new BlazorInteropEngine({ invokeMethodAsync: async (method, ...args) => {' +
    'if (method === "PlayerResumeSession") return {step}; if (method !== "PlayerRespond") throw new Error("Unexpected call");' +
    'window.answers.push(args[1].answer); return {step:{...step,version:"v2",presentation:undefined,node:{type:"terminal",id:"done",title:"Finished",' +
    'media:{},characters:[],speakers:[],lines:[],overlays:[],interaction:{type:"terminal"}}}}; } });' +
    'player.muted = true; player.resume(step.sessionId);</script>',
  }));
  await page.clock.install();
  await page.goto(url);
}

for (const input of ['pointer', 'keyboard', 'reduced'] as const) {
  test('motion reveal preserves explicit progression: ' + input, async ({ page }) => {
    await page.setViewportSize({ width: input === 'pointer' ? 1440 : 360, height: 800 });
    if (input === 'reduced') await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/__e2e__/motion-*.svg', fulfill);
    await openHarness(page);
    const player = page.locator('mystira-player');
    const cover = player.locator('[data-motion-reveal]');
    await expect(cover).toBeVisible();
    await expect(cover).toHaveAttribute('alt', '');
    const lid = player.getByRole('button', { name: 'Lift the lid', exact: true });
    const next = player.getByRole('button', { name: 'Next', exact: true });
    if (input === 'pointer') await lid.click(); else await lid.press('Space');
    const answers = () => page.evaluate(() => Reflect.get(window, 'answers'));
    if (input !== 'reduced') {
      await expect(player.getByText(clue)).toHaveCount(0);
      await expect(next).toBeDisabled();
      await page.clock.fastForward(1000);
    }
    await expect(player.getByText(clue)).toBeVisible();
    expect(await answers()).toEqual([]);
    await next.press('Enter');
    await expect(player.getByRole('heading', { name: 'Finished' })).toBeVisible();
    await expect(cover).toHaveCount(0);
    expect(await answers()).toEqual([{ kind: 'hotspot', hotspotId: 'lid' }]);
  });
}

for (const slow of ['base', 'cover'] as const) {
  test('motion reveal waits for slow artwork: ' + slow, async ({ page }) => {
    // Narrow screens offer the choices as buttons before the picture has loaded.
    await page.setViewportSize({ width: 360, height: 800 });
    await page.route('**/__e2e__/motion-*.svg', fulfill);
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/__e2e__/motion-' + slow + '.svg', async route => { await held; await fulfill(route); });
    await openHarness(page);
    const player = page.locator('mystira-player');
    const cover = player.locator('[data-motion-reveal]');
    const next = player.getByRole('button', { name: 'Next', exact: true });
    await player.getByRole('button', { name: 'Lift the lid', exact: true }).click();
    await expect(next).toBeDisabled();
    await page.clock.fastForward(2000);
    await expect(player.getByText(clue)).toHaveCount(0);
    release();
    await expect(cover).toHaveAttribute('style', /translate/);
    await expect(player.getByText(clue)).toHaveCount(0);
    await page.clock.fastForward(1000);
    await expect(player.getByText(clue)).toBeVisible();
    await expect(next).toBeEnabled();
  });
}

for (const missing of ['base', 'cover'] as const) {
  test('motion reveal shows the clue when artwork fails: ' + missing, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.route('**/__e2e__/motion-*.svg', fulfill);
    await page.route('**/__e2e__/motion-' + missing + '.svg', route => route.fulfill({ status: 404, body: '' }));
    await openHarness(page);
    const player = page.locator('mystira-player');
    await player.getByRole('button', { name: 'Lift the lid', exact: true }).click();
    await expect(player.getByText(clue)).toBeVisible();
    await expect(player.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();
  });
}

test('motion reveal stops waiting for artwork, and never moves it once the clue is out', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/__e2e__/motion-*.svg', async route => { await held; await fulfill(route); });
  await openHarness(page);
  const player = page.locator('mystira-player');
  const cover = player.locator('[data-motion-reveal]');
  await player.getByRole('button', { name: 'Lift the lid', exact: true }).click();
  await page.clock.fastForward(3000);
  await expect(player.getByText(clue)).toHaveCount(0);
  await page.clock.fastForward(1500);
  await expect(player.getByText(clue)).toBeVisible();
  await expect(player.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();
  release();
  await expect(cover).toHaveAttribute('style', /translate/);
  await expect(cover).toHaveCSS('transition-duration', '0s');
  await expect(player.getByText(clue)).toBeVisible();
});
