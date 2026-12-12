import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { parse } from 'yaml';
import { LocalEngine } from '../../src/engine/local/LocalEngine';
import { StoryYamlSchema } from '../../src/schema/story-yaml';

// Read to Me pilot, task 8.1 (browser). The built element in a real browser, with a real clip clock.
// Nothing is added to the production build: the host page and the clip are served by page.route.

const CLIP_URL = '/__e2e__/fixture-clip.wav';
const HOST_URL = '/__e2e__/host.html';
/** Long enough that a busy CI machine cannot reach the end before Pause; the last word ends past half of it, as the duration check needs. */
const CLIP_SECONDS = 8;
const SPOKEN = 'First second third.';
const TIMINGS = [
  { word: 'First', startMs: 0, endMs: 1500 },
  { word: 'second', startMs: 1700, endMs: 3200 },
  { word: 'third', startMs: 3400, endMs: 4800 },
];

/** Schema 2.1, one scene, every 2.0-required scene field present, invented names only. */
const STORY_YAML = `
schema_version: "2.1"
title: Read to Me browser fixture
description: "Invented fixture for the Read to Me browser check."
image: ""
tags: []
difficulty: Easy
session_length: Short
age_group: "6-9"
minimum_age: 6
core_axes: {}
archetypes: []
characters: []
scenes:
  - id: gate
    title: At the gate
    type: narrative
    active_character: null
    description: ${JSON.stringify(SPOKEN)}
    next_scene: null
    difficulty: null
    media:
      image: null
      audio: ${CLIP_URL}
      video: null
    branches: []
    metadata:
      creative_instruction: Invented fixture scene.
    narration_timestamps: ${JSON.stringify(TIMINGS)}
demo:
  profiles:
    - id: demo-child
      display_name: Demo Child
`;

/** A silent 16-bit mono PCM WAV of the given length. No binary is committed. */
function silentWav(seconds: number, sampleRate = 8000): Buffer {
  const samples = Math.round(seconds * sampleRate);
  const data = samples * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data, 40);
  return Buffer.concat([header, Buffer.alloc(data)]);
}

/** The step the host engine returns: the production compiler's output for the YAML above. */
async function compiledStep() {
  const story = StoryYamlSchema.parse(parse(STORY_YAML));
  // The scene has no authored `lines`; like the demo loader, ask for the unresolved demo narration (S8, speechIntent.ts).
  return new LocalEngine(story, [], undefined, 'demo-narration').startSession({ activityId: story.title, players: [] });
}

function hostPage(step: unknown): string {
  const json = JSON.stringify(step).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Read to Me harness</title></head>
<body>
  <main>
    <h1>Read to Me harness</h1>
    <button id="start" type="button">Start</button>
    <mystira-player theme="mystira-light" music="host" locale="en" notes="off"></mystira-player>
  </main>
  <script type="application/json" id="step">${json}</script>
  <script type="module">
    import '/mystira-player.js';
    const step = JSON.parse(document.getElementById('step').textContent);
    const player = document.querySelector('mystira-player');
    player.engine = {
      startSession: async () => step,
      resumeSession: async () => step,
      respond: async () => step,
    };
    window.narration = [];
    document.addEventListener('mp-narration', (event) => window.narration.push({ detail: event.detail, bubbles: event.bubbles, composed: event.composed }));
    document.getElementById('start').addEventListener('click', () => player.start({ activityId: 'fixture', players: [] }));
    window.harnessReady = true;
  </script>
</body>
</html>`;
}

/** How long after a word's start its highlight may first show, in ms. */
const LATE_TOLERANCE_MS = 250;

type Seen = { word: string; time: number };

/**
 * Keeps every clip the player creates, so the test reads the browser's own clock, and records each newly highlighted
 * word with the clip time at that frame. Recording every frame means a short word cannot be missed by polling.
 */
async function trackClips(page: Page) {
  await page.addInitScript(() => {
    const Original = window.Audio;
    const clips: HTMLAudioElement[] = [];
    const seen: { word: string; time: number }[] = [];
    Object.assign(window, { clips, seen });
    function Tracked(this: unknown, ...args: ConstructorParameters<typeof Audio>) {
      const clip = new Original(...args);
      clips.push(clip);
      return clip;
    }
    Tracked.prototype = Original.prototype;
    window.Audio = Tracked as unknown as typeof Audio;
    const frame = () => {
      const word = document.querySelector('mystira-player')?.shadowRoot?.querySelector('[class*="readingWord"]')?.textContent;
      if (word && word !== seen[seen.length - 1]?.word) seen.push({ word, time: clips[0]?.currentTime ?? -1 });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

const player = (page: Page) => page.locator('mystira-player');
const seenWords = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen[] }).seen);
const clipState = (page: Page) => page.evaluate(() => {
  const { clips } = window as unknown as { clips: HTMLAudioElement[] };
  const clip = clips[0];
  return { count: clips.length, time: clip?.currentTime ?? -1, paused: clip?.paused ?? true, src: clip?.src ?? '' };
});
const narrationEvents = (page: Page) => page.evaluate(() => (window as unknown as { narration: { detail: Record<string, unknown>; bubbles: boolean; composed: boolean }[] }).narration);

async function openHarness(page: Page) {
  const step = await compiledStep();
  const requests: string[] = [];
  await trackClips(page);
  await page.route(`**${HOST_URL}`, (route) => route.fulfill({ contentType: 'text/html', body: hostPage(step) }));
  await page.route(`**${CLIP_URL}`, (route) => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: 'audio/wav', body: silentWav(CLIP_SECONDS) });
  });
  page.on('pageerror', (error) => console.log('PAGEERROR', error.message));

  await page.goto(HOST_URL);
  await page.waitForFunction(() => (window as unknown as { harnessReady?: boolean }).harnessReady === true);
  return { requests };
}

test('Read to Me: the highlight follows the clip, Pause and Resume keep it, the Host hears each change', async ({ page }) => {
  const { requests } = await openHarness(page);
  /** Running CSS transitions and animations in the page and inside the player's shadow root. */
  const settledTransitions = () => page.evaluate(() => document.getAnimations().length
    + (document.querySelector('mystira-player')?.shadowRoot?.getAnimations().length ?? 0));

  // A click is the user gesture, so narration may begin when the first step arrives.
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(player(page).getByRole('heading', { name: 'At the gate' })).toBeVisible();

  // The highlight moves from the first word to the second with the real clip clock, never before a word's start.
  await expect.poll(async () => (await seenWords(page)).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  const seen = await seenWords(page);
  expect(seen.slice(0, 2).map((item) => item.word)).toEqual(['First', 'second']);
  expect(seen[1]!.time).toBeGreaterThan(seen[0]!.time);
  for (const item of seen) {
    const timing = TIMINGS.find((candidate) => candidate.word === item.word)!;
    // Early bound: never before the word's start. Late bound: measured from when the word should start. The 250 ms
    // tolerance covers sampling lag (the player's rAF clock, the React commit and the watcher's next frame) plus margin
    // for a slow CI frame. It is smaller than the 1700 ms gap between word starts, so a highlight one word late fails.
    const clipMs = item.time * 1000;
    expect(clipMs).toBeGreaterThanOrEqual(timing.startMs - 100);
    expect(clipMs).toBeLessThanOrEqual(timing.startMs + LATE_TOLERANCE_MS);
  }
  const first = await clipState(page);
  expect(first.count).toBe(1);
  expect(first.src).toContain(CLIP_URL);
  expect(requests).toHaveLength(1);

  // Pause keeps the position and offers Resume.
  await player(page).getByRole('button', { name: 'Pause' }).click();
  await expect(player(page).getByRole('button', { name: 'Resume' })).toBeVisible();
  const paused = await clipState(page);
  expect(paused.paused).toBe(true);
  expect(paused.time).toBeGreaterThan(0);
  await expect.poll(async () => (await clipState(page)).time, { intervals: [100, 100, 100] }).toBe(paused.time);

  // Axe sees through the shadow root. It scans the paused, settled screen (Pause clears the highlight): during the
  // 150 ms highlight colour transition the colours are mid-fade, and axe would measure those interpolated values.
  // The highlighted word itself is scanned in the reduced-motion test, where it has no transition.
  await expect.poll(settledTransitions).toBe(0);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);

  // Resume continues the same clip from where it stopped.
  await player(page).getByRole('button', { name: 'Resume' }).click();
  await expect.poll(async () => (await clipState(page)).time, { timeout: 5000 }).toBeGreaterThan(paused.time);
  const resumed = await clipState(page);
  expect(resumed.count).toBe(1);
  expect(requests).toHaveLength(1);

  // The Host's events: started, paused, resumed, each exactly {sessionId, nodeId, state}.
  const events = await narrationEvents(page);
  expect(events.slice(0, 3).map((event) => event.detail.state)).toEqual(['started', 'paused', 'resumed']);
  for (const event of events) {
    expect(Object.keys(event.detail).sort()).toEqual(['nodeId', 'sessionId', 'state']);
    expect(event.bubbles).toBe(true);
    expect(event.composed).toBe(true);
    expect(JSON.stringify(event.detail)).not.toContain(CLIP_URL);
    expect(JSON.stringify(event.detail)).not.toContain(SPOKEN);
  }
});

/** The transition-duration of the first highlighted word, read on the frame it appears. */
async function highlightTransition(page: Page): Promise<string> {
  const watching = page.evaluate(() => new Promise<string>((resolve, reject) => {
    const deadline = performance.now() + 8000;
    const look = () => {
      const word = document.querySelector('mystira-player')?.shadowRoot?.querySelector('[class*="readingWord"]');
      if (word) resolve(getComputedStyle(word).transitionDuration);
      else if (performance.now() > deadline) reject(new Error('No word was highlighted.'));
      else requestAnimationFrame(look);
    };
    look();
  }));
  await page.getByRole('button', { name: 'Start' }).click();
  return watching;
}

test('Read to Me: with motion allowed the highlight transitions (control)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openHarness(page);
  expect(await highlightTransition(page)).not.toBe('0s');
});

test('Read to Me: reduced motion removes the highlight transition', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHarness(page);
  expect(await highlightTransition(page)).toBe('0s');

  // With no transition the highlight shows its final colours at once, so axe can check the highlighted word.
  await expect(player(page).locator('[class*="readingWord"]')).toHaveCount(1);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
  await expect(player(page).locator('[class*="readingWord"]')).toHaveCount(1);
});