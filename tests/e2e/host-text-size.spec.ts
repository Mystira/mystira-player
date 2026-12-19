import { expect, test } from '@playwright/test';

test('host reading size scales the built element without clipping text or restarting the focused scene', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const storyLine = 'Read the sign carefully before walking any farther. The word on it is EchoChamberABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz.';
  const harness = '/__e2e__/host-text-size.html';
  await page.route('**' + harness, route => route.fulfill({ contentType: 'text/html', body: [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Text size harness</title>',
    '<meta name="viewport" content="width=device-width, initial-scale=1"><style>html{font-size:16px}body{margin:0}main{padding:8px}</style></head>',
    '<body><main><h1 id="host-heading">Host reading settings</h1><mystira-player theme="mystira-light"></mystira-player></main>',
    '<script type="module">',
    "import '/mystira-player.js';",
    'const player = document.querySelector("mystira-player");',
    'const scene = { type: "scene", id: "door", title: "The door", media: {}, characters: [], speakers: [], overlays: [], lines: [{ speakerId: "narrator", text: ' + JSON.stringify(storyLine) + ' }], interaction: { type: "continue" } };',
    'const base = { sessionId: "test-session", version: "1", ageGroupId: "6-9", players: [] };',
    'player.engine = { startSession: async () => { document.body.dataset.starts = String(Number(document.body.dataset.starts ?? 0) + 1); return { ...base, node: scene }; },',
    'resumeSession: async () => { document.body.dataset.resumed = "true"; return { ...base, node: scene }; },',
    'respond: async (_, { answer }) => { document.body.dataset.answer = answer.kind; return { ...base, version: "2", node: { ...scene, id: "end", type: "terminal", title: "Done", interaction: { type: "terminal" } } }; } };',
    'player.muted = true;',
    'player.start({ activityId: "synthetic-text-size", players: [] });',
    '</script></body></html>',
  ].join('\n') }));
  await page.goto(harness);

  const host = page.locator('mystira-player');
  const surface = host.locator('section[aria-label="Story player"]');
  const next = host.getByRole('button', { name: 'Next', exact: true });
  const heading = page.locator('#host-heading');
  await expect(host.getByText(storyLine, { exact: true })).toBeVisible();
  await expect(surface).toHaveCSS('font-size', '17.6px');
  const hostHeadingSize = await heading.evaluate(node => getComputedStyle(node).fontSize);
  await next.focus();

  await host.evaluate(element => element.setAttribute('text-size', '19'));
  await expect(surface).toHaveCSS('font-size', '19px');
  await expect(next).toHaveCSS('font-size', '19px');
  await expect(heading).toHaveCSS('font-size', hostHeadingSize);
  await expect(next).toBeFocused();
  const target = await next.boundingBox();
  expect(target?.width).toBeGreaterThanOrEqual(48);
  expect(target?.height).toBeGreaterThanOrEqual(48);
  await expect.poll(() => surface.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);

  await page.evaluate(() => { document.documentElement.style.fontSize = '20px'; });
  await expect(surface).toHaveCSS('font-size', '23.75px');
  await host.evaluate(element => element.setAttribute('text-size', '20'));
  await expect(surface).toHaveCSS('font-size', '22px');
  await host.evaluate(element => element.setAttribute('text-size', '13'));
  await expect(surface).toHaveCSS('font-size', '16.25px');
  await host.evaluate(element => element.removeAttribute('text-size'));
  await expect(surface).toHaveCSS('font-size', '22px');
  await expect(next).toBeFocused();

  await next.press('Enter');
  await expect(host.getByRole('heading', { name: 'Done' })).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-starts', '1');
  await expect(page.locator('body')).not.toHaveAttribute('data-resumed', 'true');
  await expect(page.locator('body')).toHaveAttribute('data-answer', 'continue');
});
