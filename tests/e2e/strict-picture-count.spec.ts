import { expect, test } from '@playwright/test';

test('strict host Count renders the plate and submits the selected IDs only on Done', async ({ page }) => {
  const path = '/__e2e__/strict-picture-count.html';
  const image = '/__e2e__/strict-picture-count.svg';
  const step = { sessionId: 'synthetic-count', version: 'v1', ageGroupId: '6-9', players: [],
    presentation: { requires: ['hotspots.picture-box@1', 'interactions.count@1'] },
    node: { id: 'count-leaves', type: 'scene', title: 'Count the leaves',
      task: { text: 'Find the green leaves.' }, accessiblePrompt: 'Use the named choices.',
      media: { imageUrl: image, alt: 'Two leaves on a page' },
      characters: [], speakers: [], lines: [], overlays: [],
      interaction: { type: 'count', targets: ['Maple leaf', 'Oak leaf'].map((label, i) =>
        ({ id: i === 0 ? 'maple' : 'oak', label, region: { shape: 'rect', x: .1 + .45 * i, y: .2, w: .2, h: .2 } })) } } };
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route('**' + image, route => route.fulfill({ contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="green"/></svg>' }));
  await page.route('**' + path, route => route.fulfill({ contentType: 'text/html', body: [
    '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">',
    '<mystira-player></mystira-player><script type="module">',
    "import { BlazorInteropEngine } from '/mystira-player.js';",
    'const step = ' + JSON.stringify(step) + ';',
    'const player = document.querySelector("mystira-player"); window.answers = [];',
    'player.engine = new BlazorInteropEngine({ invokeMethodAsync: async (method, ...args) => {',
    'if (method === "PlayerResumeSession") return { step };',
    'if (method !== "PlayerRespond") throw new Error("Unexpected host callback");',
    'window.answers.push(args[1].answer); return { step: { ...step, version: "v2", presentation: undefined,',
    'node: { id: "end", type: "terminal", title: "Finished", interaction: { type: "terminal" },',
    'media: {}, characters: [], speakers: [], lines: [], overlays: [] } } }; } });',
    'player.muted = true; player.resume(step.sessionId);</script>',
  ].join('\n') }));

  await page.goto(path);
  const player = page.locator('mystira-player');
  await expect(player.getByRole('img', { name: 'Two leaves on a page' })).toBeVisible();
  const count = player.getByRole('region', { name: 'Count picture items' });
  const list = count.getByRole('group', { name: 'Picture item list, keyboard alternative' });
  const oak = list.getByRole('button', { name: 'Oak leaf', exact: true });
  await oak.press('Space');
  await expect(count.getByRole('status')).toHaveText('1 selected');
  const answers = () => page.evaluate(() => (window as Window & { answers: unknown[] }).answers);
  expect(await answers()).toEqual([]);
  await count.getByRole('button', { name: 'Done', exact: true }).press('Enter');
  await expect(player.getByRole('heading', { name: 'Finished' })).toBeVisible();
  expect(await answers()).toEqual([{ kind: 'count', targetIds: ['oak'] }]);
});
