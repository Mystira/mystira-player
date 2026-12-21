import { expect, test } from '@playwright/test';

for (const kind of ['hotspots', 'count'] as const) {
  test(`trusted plate resolver bounds ${kind} to a live image and never loads its wire locator`, async ({ page }) => {
    const harness = '/__e2e__/host-plate.html';
    const locator = '/__e2e__/opaque-plate.png';
    let rawRequests = 0;
    await page.route('**' + locator, route => { rawRequests++; return route.abort(); });
    const targets = ['Maple', 'Oak'].map((label, i) =>
      ({ id: label.toLowerCase(), label, region: { shape: 'rect', x: .1 + .45 * i, y: .2, w: .2, h: .2 } }));
    const step = { sessionId: 'host-plate-fixture', version: 'v1', ageGroupId: '6-9', players: [],
      presentation: { requires: ['hotspots.picture-box@1', ...(kind === 'count' ? ['interactions.count@1'] : [])] },
      node: { id: 'picture', type: 'scene', title: 'Leaves',
        task: { text: 'Choose a leaf.' }, media: { imageUrl: locator, alt: 'Two leaves on a page' },
        characters: [], speakers: [], lines: [], overlays: [],
        interaction: kind === 'count' ? { type: kind, targets } : { type: kind, spots: targets } } };
    await page.setViewportSize({ width: 360, height: 800 });
    await page.route('**' + harness, route => route.fulfill({ contentType: 'text/html',
      body: `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
      <mystira-player></mystira-player><script type="module">
      import { BlazorInteropEngine } from '/mystira-player.js';
      const step = ${JSON.stringify(step)};
      const player = document.querySelector('mystira-player');
      window.answers = [];
      player.plateImageResolver = ({locator,sessionId,signal}) => new Promise(resolve => {
        window.requested = {locator,sessionId};
        signal.addEventListener('abort', () => { window.aborted = true; }, {once:true});
        window.deny = () => resolve(null);
        window.allow = () => { const canvas = document.createElement('canvas'); canvas.width = 120;
          canvas.height = 80; canvas.getContext('2d').fillRect(0,0,120,80); canvas.toBlob(resolve, 'image/png'); };
      });
      player.engine = new BlazorInteropEngine({invokeMethodAsync: async (method,...args) => {
        if (method === 'PlayerResumeSession') return {step};
        if (method !== 'PlayerRespond') throw new Error('Unexpected callback');
        window.answers.push(args[1].answer);
        return {step:{...step, version:'v2',presentation:undefined,node:{id:'end',type:'terminal',
          title:'Finished',interaction:{type:'terminal'},media:{},characters:[],speakers:[],lines:[],overlays:[]}}};
      }});
      player.muted = true; player.resume(step.sessionId);
      window.reopen = () => player.resume(step.sessionId);
      </script>` }));
    await page.goto(harness);
    const player = page.locator('mystira-player');
    const target = player.getByRole('button', { name: 'Oak', exact: true });
    await expect(player.getByText('Loading picture…')).toBeVisible();
    await expect(target).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'requested'))).toEqual({
      sessionId: 'host-plate-fixture', locator,
    });
    await page.evaluate(() => Reflect.get(window, 'deny')());
    await expect(player.getByRole('alert')).toHaveText('This picture is unavailable.');
    await expect(target).toHaveCount(0);
    await page.evaluate(() => { Reflect.deleteProperty(window, 'allow'); Reflect.get(window, 'reopen')(); });
    await expect.poll(() => page.evaluate(() => typeof Reflect.get(window, 'allow'))).toBe('function');
    expect(await page.evaluate(() => Reflect.get(window, 'aborted'))).toBe(true);
    await page.evaluate(() => Reflect.get(window, 'allow')());
    const img = player.getByRole('img', { name: 'Two leaves on a page' });
    await expect(img).toBeVisible();
    const src = await img.getAttribute('src');
    expect(src).toMatch(/^blob:/);
    const answers = () => page.evaluate(() => Reflect.get(window, 'answers'));
    expect(await answers()).toEqual([]);
    await target.press('Space');
    if (kind === 'count') {
      expect(await answers()).toEqual([]);
      await player.getByRole('button', { name: 'Done', exact: true }).press('Enter');
    }
    await expect(player.getByRole('heading', { name: 'Finished' })).toBeVisible();
    expect(await answers()).toEqual([kind === 'count' ? {kind, targetIds:['oak']} : {kind:'hotspot',hotspotId:'oak'}]);
    await expect.poll(() => page.evaluate(async (url) => {
      try { await fetch(url!); return false; } catch { return true; }
    }, src)).toBe(true);
    expect(rawRequests).toBe(0);
  });
}
