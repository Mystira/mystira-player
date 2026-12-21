import { expect, test } from '@playwright/test';

const path = '/__e2e__/strict-sequence.html';
const steps = [{ id: 'b', label: 'Second' }, { id: 'a', label: 'First' }, { id: 'c', label: 'Third' }];
const branch = { id: 'finished', type: 'terminal', title: 'The gate opens', interaction: { type: 'terminal' } };

for (const width of [1440, 360]) {
  for (const capability of ['interactions.sequence@1', 'interactions.unimplemented@1'] as const) {
    test(`strict Blazor check at ${width}px with ${capability}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const step = { sessionId: 'synthetic-interop', version: 'v1', ageGroupId: '6-9', players: [],
        presentation: { requires: [capability] },
        node: { id: 'order', type: 'check', question: { text: 'Put these three steps in order' }, attempt: 1,
          scored: true, media: {}, characters: [], speakers: [], lines: [], overlays: [],
          interaction: { type: 'sequence', items: steps } } };
      await page.route(`**${path}`, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1"><mystira-player></mystira-player><script type="module">
import { BlazorInteropEngine } from '/mystira-player.js';
const step = ${JSON.stringify(step)};
const player = document.querySelector('mystira-player');
window.calls = [];
player.engine = new BlazorInteropEngine({ invokeMethodAsync: async (method, ...args) => {
  window.calls.push({ method, args });
  if (method === 'PlayerResumeSession') return { step };
  if (method === 'PlayerRespond') return { step: { ...step, version: 'v2', presentation: undefined, node: {
    ...${JSON.stringify(branch)}, media: {}, characters: [], speakers: [], lines: [], overlays: []
  } } };
  throw new Error('Unexpected callback');
} });
player.muted = true;
player.resume(step.sessionId);
</script>` }));
      await page.clock.install();
      await page.goto(path);
      const player = page.locator('mystira-player');
      const calls = () => page.evaluate(() => (window as Window & { calls: unknown[] }).calls);
      const resume = { method: 'PlayerResumeSession', args: ['synthetic-interop'] };
      if (capability !== 'interactions.sequence@1') {
        await expect(player.getByRole('alert').getByRole('heading', { name: 'This part cannot be shown here yet' })).toBeVisible();
        await expect(player.getByRole('button', { name: 'Place First' })).toHaveCount(0);
        await page.clock.fastForward(60_000);
        expect(await calls()).toEqual([resume]);
        return;
      }
      await expect(player.getByText('Put these three steps in order', { exact: true }).first()).toBeVisible();
      await page.clock.fastForward(60_000);
      expect(await calls()).toEqual([resume]);
      for (const name of ['Place First', 'Place Second', 'Place Third', 'Done', "That's my answer"]) {
        const button = player.getByRole('button', { name, exact: true });
        if (width === 360) {
          await button.focus();
          await expect(button).toBeFocused();
          await page.keyboard.press('Space');
        } else await button.click();
        if (name !== "That's my answer") expect(await calls()).toEqual([resume]);
      }
      await expect(player.getByRole('heading', { name: 'The gate opens' })).toBeVisible();
      await page.clock.fastForward(60_000);
      expect(await calls()).toEqual([resume, {
        method: 'PlayerRespond', args: ['synthetic-interop', expect.objectContaining({
          answerRequestId: expect.any(String), nodeId: 'order', version: 'v1',
          answer: { kind: 'sequence', itemIds: ['a', 'b', 'c'] },
        })],
      }]);
    });
  }
}
