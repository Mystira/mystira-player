import { expect, test } from '@playwright/test';

const path = '/__e2e__/strict-keypad.html';
type HostWindow = Window & { calls: unknown[]; completeKeypad: () => void };

for (const input of ['pointer', 'keyboard', 'touch'] as const) {
  test.describe(input, () => {
    test.use({ viewport: { width: input === 'pointer' ? 1440 : 360, height: 800 }, hasTouch: input === 'touch' });

    for (const capability of ['interactions.keypad@1', 'interactions.keypad@2', 'interactions.unimplemented@1'] as const) {
      test('strict Blazor Keypad: ' + capability, async ({ page }) => {
        const step = { sessionId: 'synthetic-keypad', version: 'v1', ageGroupId: '6-9', players: [],
          presentation: { requires: [capability] },
          node: { id: 'enter-code', type: 'check', question: { text: 'Enter the garden code' }, attempt: 1,
            scored: true, media: {}, characters: [], speakers: [], lines: [], overlays: [],
            interaction: { type: 'keypad', maxLength: 4 } } };
        await page.route('**' + path, route => route.fulfill({ contentType: 'text/html', body:
          '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' +
          '<mystira-player></mystira-player><script type="module">' +
          "import { BlazorInteropEngine } from '/mystira-player.js';" +
          'const step = ' + JSON.stringify(step) + ';' +
          'const player = document.querySelector("mystira-player"); window.calls = [];' +
          'player.engine = new BlazorInteropEngine({ invokeMethodAsync: async (method, ...args) => {' +
          'window.calls.push({ method, args });' +
          'if (method === "PlayerResumeSession") return { step };' +
          'if (method === "PlayerRespond") { await new Promise(resolve => { window.completeKeypad = resolve; });' +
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
        const resume = { method: 'PlayerResumeSession', args: ['synthetic-keypad'] };

        if (capability !== 'interactions.keypad@1') {
          await expect(player.getByRole('alert').getByRole('heading', { name: 'This part cannot be shown here yet' })).toBeVisible();
          await expect(player.getByRole('button', { name: '0', exact: true })).toHaveCount(0);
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
        const digits = input === 'keyboard' ? ['0', '0', '7', '0'] : ['0', '0', '7'];
        const pad = player.getByRole('region', { name: 'Story keypad' });
        await expect(pad.getByRole('button', { name: 'Done', exact: true })).toBeDisabled();
        await page.clock.fastForward(60_000);
        expect(await calls()).toEqual([resume]);
        for (const name of [...digits, 'Done']) {
          if (name === 'Done') {
            await expect(pad.getByLabel(digits.length + ' of 4 digits entered')).toBeVisible();
            const zero = pad.getByRole('button', { name: '0', exact: true });
            if (digits.length === 4) await expect(zero).toBeDisabled();
            else await expect(zero).toBeEnabled();
          }
          await activate(name);
          expect(await calls()).toEqual([resume]);
        }

        const confirm = player.getByRole('button', { name: "That's my answer", exact: true });
        await activate("That's my answer");
        await expect(confirm).toBeDisabled();
        const expected = [resume, {
          method: 'PlayerRespond', args: ['synthetic-keypad', expect.objectContaining({
            answerRequestId: expect.any(String), nodeId: 'enter-code', version: 'v1',
            answer: { kind: 'keypad', value: digits.join('') },
          })],
        }];
        await page.clock.fastForward(60_000);
        expect(await calls()).toEqual(expected);
        await page.evaluate(() => (window as HostWindow).completeKeypad());
        await expect(player.getByRole('heading', { name: 'The bell rings' })).toBeVisible();
        expect(await calls()).toEqual(expected);
      });
    }
  });
}
