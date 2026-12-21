import { expect, test } from '@playwright/test';
const spots = [
  { id: 'a', label: 'Lantern', region: { shape: 'rect', x: .1, y: .1, w: .2, h: .2 } },
  { id: 'b', label: 'Basket', region: { shape: 'rect', x: .55, y: .55, w: .25, h: .25 } },
];
const path = '/__e2e__/hotspot-fallback.html';
const image = '/__e2e__/hotspot-fallback.svg';
for (const width of [1440, 360]) {
  for (const media of ['loaded', 'broken', 'missing'] as const) {
    test(`hotspot stays usable once at ${width}px with ${media} plate`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const step = { sessionId: 'fallback', version: 'v1', ageGroupId: '6-9', players: [],
        node: { type: 'scene', id: 'p', title: 'Find the lantern',
          media: media === 'missing' ? {} : { imageUrl: image, alt: 'Synthetic orchard' },
          characters: [], speakers: [], lines: [], overlays: [], interaction: { type: 'hotspots', spots } } };
      await page.route(`**${image}`, route => media === 'broken' ? route.fulfill({ status: 404, body: '' })
        : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="green"/></svg>' }));
      await page.route(`**${path}`, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><mystira-player></mystira-player><script type="module">
        import '/mystira-player.js';
        const step = ${JSON.stringify(step)};
        const p = document.querySelector('mystira-player');
        window.answers = [];
        p.engine = { startSession: async () => step, resumeSession: async () => step, respond: async (_, input) => {
          window.answers.push(input.answer);
          return { ...step, version:'v2', node: {...step.node, type:'terminal', id:'end', title:'Done', interaction:{ type:'terminal' } } };
        }};
        p.muted = true; p.start({ activityId: 'fallback', players: [] });
        </script>` }));
      await page.clock.install();
      await page.goto(path);
      const player = page.locator('mystira-player');
      const target = player.getByRole('button', { name: 'Lantern', exact: true });
      const list = player.getByRole('group', { name: 'Choose an object' });
      if (media === 'loaded') await expect(player.getByRole('img', { name: 'Synthetic orchard' })).toBeVisible();
      const fallback = width < 500 || media !== 'loaded';
      await expect(list).toHaveCount(fallback ? 1 : 0);
      if (fallback) await expect(list.getByRole('button', { name: 'Lantern' })).toBeVisible();
      else await expect(target).toBeVisible();
      await page.clock.fastForward(60_000);
      const answers = () => page.evaluate(() => (window as Window & { answers: unknown[] }).answers);
      expect(await answers()).toEqual([]);
      if (fallback) { await target.focus(); await expect(target).toBeFocused(); await page.keyboard.press('Space'); }
      else await target.click();
      await expect(player.getByRole('heading', { name: 'Done' })).toBeVisible();
      await page.clock.fastForward(60_000);
      expect(await answers()).toEqual([{ kind: 'hotspot', hotspotId: 'a' }]);
    });
  }
}
