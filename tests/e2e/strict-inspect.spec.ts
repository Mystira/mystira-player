import { expect, test } from '@playwright/test';

const path = '/__e2e__/strict-inspect.html';
type HostWindow = Window & { calls: unknown[]; completeInspect: () => void };

for (const input of ['pointer', 'keyboard', 'touch'] as const) {
  test.describe(input, () => {
    test.use({ viewport: { width: input === 'pointer' ? 1440 : 360, height: 800 }, hasTouch: input === 'touch' });

    for (const capability of ['interactions.inspect@1', 'interactions.inspect@2', 'interactions.unimplemented@1'] as const) {
      test('strict Blazor Inspect: ' + capability, async ({ page }) => {
        const step = { sessionId: 'synthetic-inspect', version: 'v1', ageGroupId: '6-9', players: [],
          presentation: { requires: [capability] },
          node: { id: 'read-notice', type: 'check', question: { text: 'Inspect the notice' }, attempt: 1,
            scored: true, media: {}, characters: [], speakers: [], lines: [], overlays: [],
            interaction: { type: 'inspect', minMarks: input === 'touch' ? 0 : 2, document: { kind: 'sign', title: 'Trail notice', parts: [
              { id: 'north', role: 'heading', text: 'North path' }, { id: 'park', role: 'text', text: 'Park closes at dusk' },
              { id: 'leave', role: 'footer', text: 'Please check the gates' },
            ] } } } };
        await page.route('**' + path, route => route.fulfill({ contentType: 'text/html', body:
          '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
          '<mystira-player></mystira-player><script type="module">' +
          "import { BlazorInteropEngine } from '/mystira-player.js';" +
          'const step = ' + JSON.stringify(step) + ';' +
          'const player = document.querySelector("mystira-player"); window.calls = [];' +
          'player.engine = new BlazorInteropEngine({ invokeMethodAsync: async (method, ...args) => {' +
          'window.calls.push({ method, args });' +
          'if (method === "PlayerResumeSession") return { step };' +
          'if (method === "PlayerRespond") { await new Promise(resolve => { window.completeInspect = resolve; });' +
          'return { step: { ...step, version: "v2", presentation: undefined, node: {' +
          'id: "finished", type: "terminal", title: "The bell rings", interaction: { type: "terminal" },' +
          'media: {}, characters: [], speakers: [], lines: [], overlays: [] } } }; }' +
          'throw new Error("Unexpected callback"); } });' +
          'player.muted = true; player.resume(step.sessionId);</script>',
        }));
        await page.clock.install();
        await page.goto(path);
        const player = page.locator('mystira-player');
        const calls = () => page.evaluate(() => (window as HostWindow).calls);
        const resume = { method: 'PlayerResumeSession', args: ['synthetic-inspect'] };

        if (capability !== 'interactions.inspect@1') {
          await expect(player.getByRole('alert').getByRole('heading', { name: 'This part cannot be shown here yet' })).toBeVisible();
          await expect(player.getByRole('button', { name: 'Mark heading: North path', exact: true })).toHaveCount(0);
          await page.clock.fastForward(60_000);
          expect(await calls()).toEqual([resume]);
          return;
        }

        const activate = async (name: string) => {
          const button = player.getByRole('button', { name, exact: true });
          if (input === 'keyboard') {
            await button.focus();
            await expect(button).toBeFocused();
            await page.keyboard.press('Space');
          } else if (input === 'touch') await button.tap();
          else await button.click();
        };
        await expect(player.getByRole('heading', { name: 'Trail notice' })).toBeVisible();
        const none = input === 'touch';
        if (!none) await expect(player.getByRole('button', { name: 'Done', exact: true })).toBeDisabled();
        await page.clock.fastForward(60_000);
        expect(await calls()).toEqual([resume]);
        for (const name of none ? ['Nothing is wrong'] : ['Mark footer: Please check the gates', 'Mark heading: North path', 'Done']) {
          await activate(name);
          expect(await calls()).toEqual([resume]);
        }

        const confirm = player.getByRole('button', { name: "That's my answer", exact: true });
        await activate("That's my answer");
        await expect(confirm).toBeDisabled();
        const expected = [resume, {
          method: 'PlayerRespond', args: ['synthetic-inspect', expect.objectContaining({
            answerRequestId: expect.any(String), nodeId: 'read-notice', version: 'v1',
            answer: { kind: 'inspect', partIds: none ? [] : ['north', 'leave'] },
          })],
        }];
        await page.clock.fastForward(60_000);
        expect(await calls()).toEqual(expected);
        await page.evaluate(() => (window as HostWindow).completeInspect());
        await expect(player.getByRole('heading', { name: 'The bell rings' })).toBeVisible();
        expect(await calls()).toEqual(expected);
      });
    }
  });
}
