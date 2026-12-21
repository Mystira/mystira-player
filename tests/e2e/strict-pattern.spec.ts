import { expect, test } from '@playwright/test';

const path = '/__e2e__/strict-pattern.html';
const demo = ['a', 'b', 'a'];
const steps = [{ id: 'a', label: 'Amber' }, { id: 'b', label: 'Blue' }, { id: 'c', label: 'Coral' }];
type HostWindow = Window & { calls: unknown[]; completePattern: () => void };

for (const input of ['pointer', 'keyboard', 'touch'] as const) {
  test.describe(input, () => {
    test.use({ viewport: { width: input === 'pointer' ? 1440 : 360, height: 800 }, hasTouch: input === 'touch' });

    for (const capability of ['interactions.pattern@1', 'interactions.pattern@2', 'interactions.unimplemented@1'] as const) {
      test('strict Blazor Pattern: ' + capability, async ({ page }) => {
        const step = { sessionId: 'synthetic-pattern', version: 'v1', ageGroupId: '6-9', players: [],
          presentation: { requires: [capability] },
          node: { id: 'repeat', type: 'check', question: { text: 'Repeat these pads' }, attempt: 1,
            scored: true, media: {}, characters: [], speakers: [], lines: [], overlays: [],
            interaction: { type: 'pattern', steps, demo } } };
        await page.route('**' + path, route => route.fulfill({ contentType: 'text/html', body:
          '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
          '<mystira-player></mystira-player><script type="module">' +
          "import { BlazorInteropEngine } from '/mystira-player.js';" +
          'const step = ' + JSON.stringify(step) + ';' +
          'const player = document.querySelector("mystira-player"); window.calls = [];' +
          'player.engine = new BlazorInteropEngine({ invokeMethodAsync: async (method, ...args) => {' +
          'window.calls.push({ method, args });' +
          'if (method === "PlayerResumeSession") return { step };' +
          'if (method === "PlayerRespond") { await new Promise(resolve => { window.completePattern = resolve; });' +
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
        const resume = { method: 'PlayerResumeSession', args: ['synthetic-pattern'] };

        if (capability !== 'interactions.pattern@1') {
          await expect(player.getByRole('alert').getByRole('heading', { name: 'This part cannot be shown here yet' })).toBeVisible();
          await expect(player.getByRole('button', { name: 'Amber', exact: true })).toHaveCount(0);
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
        await expect(player.getByRole('heading', { name: 'Watch the pattern' })).toBeVisible();
        await expect(player.getByRole('list', { name: 'Pattern to repeat' }).getByRole('listitem'))
          .toHaveText(['Amber', 'Blue', 'Amber']);
        await page.clock.fastForward(60_000);
        expect(await calls()).toEqual([resume]);
        for (const name of ['Amber', 'Blue', 'Amber', 'Done']) {
          await activate(name);
          expect(await calls()).toEqual([resume]);
        }

        const confirm = player.getByRole('button', { name: "That's my answer", exact: true });
        await activate("That's my answer");
        await expect(confirm).toBeDisabled();
        const expected = [resume, {
          method: 'PlayerRespond', args: ['synthetic-pattern', expect.objectContaining({
            answerRequestId: expect.any(String), nodeId: 'repeat', version: 'v1',
            answer: { kind: 'pattern', stepIds: ['a', 'b', 'a'] },
          })],
        }];
        await page.clock.fastForward(60_000);
        expect(await calls()).toEqual(expected);
        await page.evaluate(() => (window as HostWindow).completePattern());
        await expect(player.getByRole('heading', { name: 'The bell rings' })).toBeVisible();
        expect(await calls()).toEqual(expected);
      });
    }
  });
}
