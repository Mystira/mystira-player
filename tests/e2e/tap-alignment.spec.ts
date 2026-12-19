import { inflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
// Tap targets must sit on the picture as painted, at any viewport size and for any plate proportions (staged-scenes
// requirement 8.1). The embedded <mystira-player> element shows the plate letterboxed in a bordered stage, so the stage
// box is not the picture box. Each synthetic plate paints a marker exactly where each region is; the test checks the
// target boxes against the painted picture, samples screenshot pixels around each target edge (targets are transparent),
// and hit-tests the marker centres. Headless Chromium; synthetic plates; not Fire Door content or device acceptance.

const HOST_URL = '/__e2e__/tap-alignment.html';
const BACKGROUND = [40, 120, 200] as const;
const MARKER = [240, 30, 160] as const;
const spots = [
  { id: 'a', label: 'Spot A', region: { shape: 'rect', x: 0.1, y: 0.1, w: 0.2, h: 0.2 } },
  { id: 'b', label: 'Spot B', region: { shape: 'rect', x: 0.6, y: 0.55, w: 0.3, h: 0.35 } },
  { id: 'c', label: 'Spot C', region: { shape: 'circle', x: 0.45, y: 0.75, r: 0.08 } },
] as const;
type Spot = (typeof spots)[number];

function plateSvg(width: number, height: number): string {
  const marks = spots.map(({ region }) => region.shape === 'rect'
    ? `<rect x="${region.x * width}" y="${region.y * height}" width="${region.w * width}" height="${region.h * height}" fill="rgb(${MARKER})"/>`
    : `<ellipse cx="${region.x * width}" cy="${region.y * height}" rx="${region.r * width}" ry="${region.r * height}" fill="rgb(${MARKER})"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges"><rect width="${width}" height="${height}" fill="rgb(${BACKGROUND})"/>${marks}</svg>`;
}

const SHARED_CLUE = 'Which spot is nearest the top-left corner? Spot A is above and left of Spot B.';
const CONSEQUENCE = 'The panel swings open.';

function hostPage(plateUrl: string, exactPictureBox = false, verifyAnswer = false): string {
  const step = {
    sessionId: 's', version: 'v1', ageGroupId: '10-12', players: [],
    ...(exactPictureBox ? { presentation: { requires: ['hotspots.picture-box@1'] } } : {}),
    node: { type: 'scene', id: 'probe', title: 'Tap alignment', media: { imageUrl: plateUrl, alt: verifyAnswer ? 'A panel: Spot A is above and left of Spot B.' : 'A synthetic plate' }, characters: [], speakers: [], lines: [], overlays: [], interaction: { type: 'hotspots', spots: exactPictureBox ? spots.filter(({ region }) => region.shape === 'rect') : spots },
      ...(exactPictureBox ? { task: { text: verifyAnswer ? SHARED_CLUE : 'Choose a marked shape.' }, accessiblePrompt: verifyAnswer ? SHARED_CLUE : 'Choose one of the two named spots.' } : {}),
    },
  };
  const json = JSON.stringify(step).replace(/</g, '\\u003c');
  const consequenceJson = JSON.stringify(CONSEQUENCE).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tap alignment</title></head><body><main><mystira-player theme="mystira-light" music="host" locale="en" notes="off"></mystira-player></main><script type="application/json" id="step">${json}</script><script type="module">import '/mystira-player.js'; const step = JSON.parse(document.getElementById('step').textContent); const player = document.querySelector('mystira-player'); player.engine = { startSession: async () => step, resumeSession: async () => step, respond: async (id, submission) => { if (!${verifyAnswer}) return step; (window.answers ??= []).push({ id, answer: submission.answer }); if (submission.answer.kind !== 'hotspot' || submission.answer.hotspotId !== 'a') throw new Error('Expected target a'); return { sessionId: step.sessionId, version: 'v2', ageGroupId: step.ageGroupId, players: [], node: { id: 'consequence', type: 'scene', title: 'Result', media: {}, characters: [], speakers: [], lines: [], overlays: [], task: { text: ${consequenceJson} }, interaction: { type: 'continue' } } }; } }; player.start({ activityId: 'synthetic', players: [] });</script></body></html>`;
}

/** The RGB of one screen pixel, from a 1x1 PNG screenshot. Any PNG filter gives the raw value for a lone pixel. */
async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  const png = await page.screenshot({ clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1 } });
  let offset = 8;
  const data: Buffer[] = [];
  let channels = 4;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    if (type === 'IHDR') channels = png[offset + 8 + 9] === 2 ? 3 : 4;
    if (type === 'IDAT') data.push(png.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  return [...raw.subarray(1, 1 + Math.min(channels, 3))];
}
// The stage may tint the plate (theme veil, fade), so a sample is classified by hue, not matched exactly: the marker is
// red-dominant and the plate background blue-dominant, in the SVG and on screen.
const near = (actual: number[], expected: readonly number[]) => expected === MARKER ? actual[0]! - actual[2]! > 20 : actual[2]! - actual[0]! > 20;

async function open(page: Page, plate: { width: number; height: number }) {
  const plateUrl = `/__e2e__/plate-${plate.width}x${plate.height}.svg`;
  await page.route(`**${plateUrl}`, (route) => route.fulfill({ contentType: 'image/svg+xml', body: plateSvg(plate.width, plate.height) }));
  await page.route(`**${HOST_URL}`, (route) => route.fulfill({ contentType: 'text/html', body: hostPage(plateUrl) }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(HOST_URL);
  await page.locator('mystira-player').getByRole('button', { name: 'Spot A' }).waitFor();
  await page.waitForFunction(() => { const image = document.querySelector('mystira-player')?.shadowRoot?.querySelector<HTMLImageElement>('img[alt="A synthetic plate"]'); return !!image && image.complete && image.naturalWidth > 0; });
  await page.mouse.move(0, 0);
}

/** The painted picture box in page coordinates, from the stage's inner box and the CSS object-fit: contain rule. */
async function painted(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector('mystira-player')!.shadowRoot!;
    const image = root.querySelector<HTMLImageElement>('img[alt="A synthetic plate"]')!;
    const stage = image.parentElement!;
    const box = stage.getBoundingClientRect();
    const left = box.left + stage.clientLeft, top = box.top + stage.clientTop, W = stage.clientWidth, H = stage.clientHeight;
    const scale = Math.min(W / image.naturalWidth, H / image.naturalHeight);
    const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
    return { left: left + (W - width) / 2, top: top + (H - height) / 2, width, height, stage: { W, H } };
  });
}

const expectedBox = (picture: { left: number; top: number; width: number; height: number }, spot: Spot) => spot.region.shape === 'rect'
  ? { x: picture.left + spot.region.x * picture.width, y: picture.top + spot.region.y * picture.height, w: spot.region.w * picture.width, h: spot.region.h * picture.height }
  : { x: picture.left + (spot.region.x - spot.region.r) * picture.width, y: picture.top + (spot.region.y - spot.region.r) * picture.height, w: spot.region.r * 2 * picture.width, h: spot.region.r * 2 * picture.height };

const plates = [
  { name: '1376:768', width: 1376, height: 768 },
  { name: '16:9', width: 1600, height: 900 },
  { name: '4:3', width: 1200, height: 900 },
  { name: '21:9', width: 2100, height: 900 },
  { name: '3:4 portrait', width: 900, height: 1200 },
];
const viewports = [{ width: 1920, height: 1080 }, { width: 1280, height: 900 }, { width: 1024, height: 768 }, { width: 800, height: 600 }];

for (const viewport of viewports) {
  for (const plate of plates) {
    test(`${viewport.width}x${viewport.height}, ${plate.name} plate: every target sits on its marker`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page, plate);
      const picture = await painted(page);
      for (const spot of spots) {
        const button = page.locator('mystira-player').getByRole('button', { name: spot.label });
        const actual = (await button.boundingBox())!;
        const expected = expectedBox(picture, spot);
        // Geometry: the target box is the region on the painted picture (targets here exceed the 44 px minimum).
        for (const [key, value] of [['x', actual.x - expected.x], ['y', actual.y - expected.y], ['w', actual.width - expected.w], ['h', actual.height - expected.h]] as const) {
          expect(Math.abs(value), `${spot.id} ${key} off by ${value.toFixed(2)} px (stage ${picture.stage.W}x${picture.stage.H})`).toBeLessThanOrEqual(1);
        }
        const cx = actual.x + actual.width / 2, cy = actual.y + actual.height / 2;
        // Pixels: the marker is under the target, and the plate background is just outside it.
        expect(near(await pixel(page, cx, cy), MARKER), `${spot.id} centre is not on its marker`).toBe(true);
        if (spot.region.shape === 'rect') {
          for (const [x, y, colour, where] of [
            [actual.x + 3, cy, MARKER, 'inside left'], [actual.x - 3, cy, BACKGROUND, 'outside left'],
            [actual.x + actual.width - 3, cy, MARKER, 'inside right'], [actual.x + actual.width + 3, cy, BACKGROUND, 'outside right'],
            [cx, actual.y + 3, MARKER, 'inside top'], [cx, actual.y - 3, BACKGROUND, 'outside top'],
            [cx, actual.y + actual.height - 3, MARKER, 'inside bottom'], [cx, actual.y + actual.height + 3, BACKGROUND, 'outside bottom'],
          ] as const) expect(near(await pixel(page, x, y), colour), `${spot.id} ${where}`).toBe(true);
        }
        // Hit test: a tap at the marker's centre reaches this target.
        const hit = await page.evaluate(([x, y]) => document.querySelector('mystira-player')!.shadowRoot!.elementFromPoint(x!, y!)?.closest('button')?.getAttribute('aria-label'), [cx, cy]);
        expect(hit).toBe(spot.label);
      }
    });
  }
}

test('tagged picture-box waits for the exact picture and preserves keyboard focus as geometry changes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const plateUrl = '/__e2e__/strict-portrait.svg';
  let releaseImage!: () => void;
  const gate = new Promise<void>((resolve) => { releaseImage = resolve; });
  await page.route(`**${plateUrl}`, async (route) => {
    await gate;
    await route.fulfill({ contentType: 'image/svg+xml', body: plateSvg(900, 1200) });
  });
  await page.route(`**${HOST_URL}`, (route) => route.fulfill({ contentType: 'text/html', body: hostPage(plateUrl, true) }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(HOST_URL, { waitUntil: 'domcontentloaded' });

  const player = page.locator('mystira-player');
  const list = player.getByRole('group', { name: 'Choose an object' });
  const listButton = list.getByRole('button', { name: 'Spot A' });
  const tapLayer = player.locator('[data-tap-layer]');
  await expect(listButton).toBeVisible();
  await expect(player.getByText('Choose one of the two named spots.')).toBeAttached();
  await expect(tapLayer).toHaveCount(0);
  await listButton.focus();
  releaseImage();

  const tap = tapLayer.getByRole('button', { name: 'Spot A' });
  await expect(tap).toBeFocused();
  const actual = (await tap.boundingBox())!;
  const expected = expectedBox(await painted(page), spots[0]);
  expect(Math.abs(actual.x - expected.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(actual.y - expected.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(actual.width - expected.w)).toBeLessThanOrEqual(1);
  expect(Math.abs(actual.height - expected.h)).toBeLessThanOrEqual(1);
  // Focus intentionally paints an opaque-ish focus surface over A. Hit-test A on the marker, and sample
  // the painted marker under unfocused B instead of treating that focus surface as transparent.
  const hit = await page.evaluate(([x, y]) => document.querySelector('mystira-player')!.shadowRoot!.elementFromPoint(x!, y!)?.closest('button')?.getAttribute('aria-label'), [actual.x + actual.width / 2, actual.y + actual.height / 2]);
  expect(hit).toBe('Spot A');
  const other = (await tapLayer.getByRole('button', { name: 'Spot B' }).boundingBox())!;
  expect(near(await pixel(page, other.x + other.width / 2, other.y + other.height / 2), MARKER)).toBe(true);

  await page.setViewportSize({ width: 390, height: 750 });
  await expect(listButton).toBeFocused();
  await expect(tapLayer).toHaveCount(0);
});

test('tagged picture-box keeps named choices without painting targets on a failed image', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const plateUrl = '/__e2e__/failed-picture-box.svg';
  await page.route(`**${plateUrl}`, (route) => route.fulfill({ status: 404 }));
  await page.route(`**${HOST_URL}`, (route) => route.fulfill({ contentType: 'text/html', body: hostPage(plateUrl, true) }));
  await page.goto(HOST_URL);

  const player = page.locator('mystira-player');
  await expect(player.locator('[role="img"][aria-label="A synthetic plate"]')).toBeVisible();
  await expect(player.locator('[data-tap-layer]')).toHaveCount(0);
  await expect(player.getByRole('group', { name: 'Choose an object' }).getByRole('button', { name: 'Spot A' })).toBeVisible();
});

for (const imageLoads of [true, false]) {
  test(`tagged picture and named-list choices submit the same answer and consequence (${imageLoads ? 'picture' : 'failed image'})`, async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 1280, height: 900 });
    const plateUrl = '/__e2e__/clue-panel.svg';
    await page.route(`**${plateUrl}`, (route) => imageLoads
      ? route.fulfill({ contentType: 'image/svg+xml', body: plateSvg(900, 1200) })
      : route.fulfill({ status: 404 }));
    await page.route(`**${HOST_URL}`, (route) => route.fulfill({ contentType: 'text/html', body: hostPage(plateUrl, true, true) }));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(HOST_URL);

    const player = page.locator('mystira-player');
    const plane = imageLoads ? player.locator('[data-tap-layer]') : player.getByRole('group', { name: 'Choose an object' });
    const answer = plane.getByRole('button', { name: 'Spot A', exact: true });
    const answers = () => page.evaluate(() => (window as unknown as { answers?: unknown[] }).answers ?? []);
    await expect(answer).toBeVisible();
    await expect(plane.getByRole('button', { name: 'Spot B', exact: true })).toBeVisible();
    await expect(player.getByText(SHARED_CLUE, { exact: true }).first()).toBeVisible();
    await expect(player.getByText(SHARED_CLUE, { exact: true })).toHaveCount(2);
    if (!imageLoads) {
      await expect(player.locator('[data-tap-layer]')).toHaveCount(0);
      await expect(player.getByRole('img', { name: 'A panel: Spot A is above and left of Spot B.' })).toBeVisible();
    }

    await page.clock.fastForward(60_000);
    await expect(answer).toBeEnabled();
    expect(await answers()).toEqual([]);
    await expect(player.getByText(CONSEQUENCE)).toHaveCount(0);

    if (imageLoads) await answer.click();
    else await answer.press('Enter');
    await expect(player.getByText(CONSEQUENCE, { exact: true })).toBeVisible();
    await expect(answer).toHaveCount(0);
    await page.clock.fastForward(60_000);
    expect(await answers()).toEqual([{ id: 's', answer: { kind: 'hotspot', hotspotId: 'a' } }]);
    await expect(player.getByText(CONSEQUENCE, { exact: true })).toBeVisible();
  });
}
