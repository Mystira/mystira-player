import { expect, test, type Page } from '@playwright/test';

async function openNumericStory(page: Page, interaction: object) {
  const harness = '/__e2e__/numeric-readouts.html';
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route('**' + harness, route => route.fulfill({ contentType: 'text/html', body: [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Story number controls</title>',
    '<meta name="viewport" content="width=device-width, initial-scale=1"><style>html{font-size:16px}</style></head>',
    '<body><mystira-player></mystira-player><script type="module">',
    "import '/mystira-player.js';",
    'const player = document.querySelector("mystira-player");',
    'const node = { type: "scene", id: "opening", title: "The garden gate", media: {}, characters: [], speakers: [], overlays: [], lines: [], interaction: ' + JSON.stringify(interaction) + ' };',
    'const base = { sessionId: "numeric-story", version: "1", ageGroupId: "6-9", players: [] };',
    'player.engine = { startSession: async () => ({ ...base, node }), resumeSession: async () => ({ ...base, node }),',
    'respond: async (_, { answer }) => { document.body.dataset.answer = JSON.stringify(answer); return { ...base, version: "2", node: { ...node, id: "end", type: "terminal", title: "Finished", interaction: { type: "terminal" } } }; } };',
    'player.muted = true; player.start({ activityId: "numeric-story", players: [] });',
    '</script></body></html>',
  ].join('\n') }));
  await page.goto(harness);
  return page.locator('mystira-player');
}

test('keypad readout keeps its spacing, touch target and keyboard answer', async ({ page }) => {
  const player = await openNumericStory(page, { type: 'keypad', maxLength: 2, reference: 'Garden code' });
  const keypad = player.getByRole('region', { name: 'Story keypad' });
  const readout = keypad.locator('p[aria-label]');
  await expect(readout).toHaveAttribute('aria-label', '0 of 2 digits entered');
  await expect(readout).toHaveCSS('margin-top', '3.2px');
  await expect(readout).toHaveCSS('margin-bottom', '3.2px');
  const note = keypad.getByText('No real call is made from this story keypad.');
  await expect(note).toHaveCSS('margin-top', '3.2px');
  const digit = keypad.getByRole('button', { name: '3', exact: true });
  const bounds = await digit.boundingBox();
  expect(bounds?.height).toBeGreaterThanOrEqual(48);
  expect(bounds?.width).toBeGreaterThanOrEqual(48);
  await digit.press('Space');
  await expect(readout).toHaveAttribute('aria-label', '1 of 2 digits entered');
  await expect(page.locator('body')).not.toHaveAttribute('data-answer', /.+/);
  await keypad.getByRole('button', { name: 'Done', exact: true }).press('Enter');
  await expect(page.locator('body')).toHaveAttribute('data-answer', JSON.stringify({ kind: 'keypad', value: '3' }));
  await expect(player.getByRole('heading', { name: 'Finished' })).toBeVisible();
});

test('count readout keeps its live announcement, spacing and keyboard alternative', async ({ page }) => {
  const player = await openNumericStory(page, {
    type: 'count',
    targets: ['one', 'two'].map((id, index) => ({ id, label: id, region: { shape: 'rect', x: index * .4, y: 0, w: .2, h: .2 } })),
  });
  const count = player.getByRole('region', { name: 'Count picture items' });
  const readout = count.getByRole('status');
  await expect(readout).toHaveAttribute('aria-live', 'polite');
  await expect(readout).toHaveText('0 selected');
  await expect(readout).toHaveCSS('margin-top', '3.2px');
  await expect(readout).toHaveCSS('margin-bottom', '3.2px');
  const list = count.getByRole('group', { name: 'Picture item list, keyboard alternative' });
  const target = list.getByRole('button', { name: 'one', exact: true });
  await target.press('Space');
  await expect(target).toHaveAttribute('aria-pressed', 'true');
  await expect(readout).toHaveText('1 selected');
  await expect(page.locator('body')).not.toHaveAttribute('data-answer', /.+/);
  await count.getByRole('button', { name: 'Done', exact: true }).press('Enter');
  await expect(page.locator('body')).toHaveAttribute('data-answer', JSON.stringify({ kind: 'count', targetIds: ['one'] }));
  await expect(player.getByRole('heading', { name: 'Finished' })).toBeVisible();
});
