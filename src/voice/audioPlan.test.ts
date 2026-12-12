import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { planSceneAudio, type LineAudioFacts, type SceneAudioFacts, type VideoAudio } from './audioPlan';

const contents = fc.uniqueArray(fc.constantFrom('speech' as const, 'music' as const, 'effects' as const), { minLength: 1, maxLength: 3 });
const bakedAudio = fc.record({ trackMode: fc.constant('baked_audio' as const), contains: contents, speechLanguage: fc.option(fc.constantFrom('en', 'af', 'de-DE'), { nil: undefined }) })
  .map(({ speechLanguage, ...rest }): VideoAudio => (speechLanguage ? { ...rest, speechLanguage } : rest));
/** A silent class with something extra, so it breaks the O1 shape. */
const malformedSilent = fc.oneof(
  fc.record({ trackMode: fc.constant('silent'), contains: contents }),
  fc.record({ trackMode: fc.constant('silent'), speechLanguage: fc.constant('en') }),
);
/** Values the plan may meet at runtime from a Host adapter that did not normalise: none of them is a valid silent class. */
const notSilent: fc.Arbitrary<unknown> = fc.oneof(
  fc.constant(undefined), fc.constant(null), bakedAudio, malformedSilent,
  fc.record({ trackMode: fc.string().filter((value) => value !== 'silent') }),
  fc.constant({}), fc.constant('silent'), fc.constant(['silent']), fc.integer(),
);
const silent = fc.constant<VideoAudio>({ trackMode: 'silent' });
const video = fc.oneof(fc.constant(undefined), silent.map((audio) => ({ audio })), notSilent.map((audio) => ({ audio: audio as VideoAudio })));
const line: fc.Arbitrary<LineAudioFacts> = fc.record({ hasClip: fc.boolean(), clipFailed: fc.option(fc.boolean(), { nil: undefined }) })
  .map(({ hasClip, clipFailed }) => (clipFailed === undefined ? { hasClip } : { hasClip, clipFailed }));
const scene: fc.Arbitrary<SceneAudioFacts> = fc.record({ video, lines: fc.array(line, { maxLength: 8 }), speechPermitted: fc.boolean() });

const isAllowedVideo = (facts: SceneAudioFacts) => facts.video === undefined
  || (typeof facts.video.audio === 'object' && facts.video.audio !== null && Object.keys(facts.video.audio).length === 1 && facts.video.audio.trackMode === 'silent');

describe('planSceneAudio', () => {
  // Feature: player-audio, Property 3: One voice per displayed line
  // Validates: Requirements 3.4, 3.5, 3.6, 12.2
  it('gives every displayed line exactly one voice, and never speech to a line that has a clip', () => {
    fc.assert(fc.property(scene, (facts) => {
      const plan = planSceneAudio(facts);
      expect(plan.perLine).toHaveLength(facts.lines.length);
      plan.perLine.forEach((voice, index) => {
        expect(['clip', 'speech', 'none']).toContain(voice);
        if (facts.lines[index]!.hasClip) expect(voice).not.toBe('speech');
      });
    }), { numRuns: 200 });
  });

  // Feature: player-audio, Property 4: Classification decides whether narration may start (plan part)
  // Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.8, 4.7
  it('allows narration only with no video or a video classified exactly silent, and otherwise leaves every line silent', () => {
    fc.assert(fc.property(scene, (facts) => {
      const plan = planSceneAudio(facts);
      if (isAllowedVideo(facts)) {
        expect(plan.narration).toBe('allowed');
        expect(plan.videoSound).toBe('none');
      } else {
        expect(plan.narration).toBe('suppressed');
        expect(plan.videoSound).toBe('foreground');
        expect(plan.perLine.every((voice) => voice === 'none')).toBe(true);
      }
    }), { numRuns: 200 });
  });

  it('leaves a line whose clip failed silent, whether or not speech is permitted', () => {
    fc.assert(fc.property(fc.oneof(fc.constant(undefined), silent.map((audio) => ({ audio }))), fc.boolean(), (allowedVideo, speechPermitted) => {
      const plan = planSceneAudio({ video: allowedVideo, lines: [{ hasClip: true, clipFailed: true }], speechPermitted });
      expect(plan.perLine).toEqual(['none']);
    }), { numRuns: 100 });
  });

  it('plans speech exactly for a line with no clip, when narration is allowed and speech is permitted', () => {
    fc.assert(fc.property(scene, (facts) => {
      const plan = planSceneAudio(facts);
      plan.perLine.forEach((voice, index) => {
        const expectSpeech = !facts.lines[index]!.hasClip && plan.narration === 'allowed' && facts.speechPermitted;
        expect(voice === 'speech').toBe(expectSpeech);
      });
    }), { numRuns: 200 });
  });

  it('ignores clipFailed on a line that has no clip', () => {
    for (const speechPermitted of [true, false]) {
      const withFlag = planSceneAudio({ video: undefined, lines: [{ hasClip: false, clipFailed: true }], speechPermitted });
      const withoutFlag = planSceneAudio({ video: undefined, lines: [{ hasClip: false }], speechPermitted });
      expect(withFlag).toEqual(withoutFlag);
      expect(withFlag.perLine).toEqual([speechPermitted ? 'speech' : 'none']);
    }
  });

  it.each<[string, VideoAudio]>([
    ['a missing classification', undefined],
    ['baked_audio with speech', { trackMode: 'baked_audio', contains: ['speech'], speechLanguage: 'en' }],
    ['baked_audio with music only', { trackMode: 'baked_audio', contains: ['music'] }],
    ['baked_audio with effects only', { trackMode: 'baked_audio', contains: ['effects'] }],
  ])('treats a video with %s as owning the foreground and narrates nothing', (_label, audio) => {
    const plan = planSceneAudio({ video: { audio }, lines: [{ hasClip: true }, { hasClip: false }], speechPermitted: true });
    expect(plan).toEqual({ videoSound: 'foreground', narration: 'suppressed', perLine: ['none', 'none'] });
  });

  it.each<[string, unknown]>([
    ['silent with contains', { trackMode: 'silent', contains: ['speech'] }],
    ['silent with speechLanguage', { trackMode: 'silent', speechLanguage: 'en' }],
    ['an unknown trackMode', { trackMode: 'muted' }],
    ['an empty object', {}],
    ['null', null],
    ['an array', ['silent']],
    ['a string', 'silent'],
  ])('does not treat %s as a silent video', (_label, audio) => {
    const plan = planSceneAudio({ video: { audio: audio as VideoAudio }, lines: [{ hasClip: true }], speechPermitted: true });
    expect(plan.narration).toBe('suppressed');
    expect(plan.perLine).toEqual(['none']);
  });

  it('keeps the line order for a scene with no video', () => {
    const plan = planSceneAudio({ video: undefined, lines: [{ hasClip: true }, { hasClip: false }, { hasClip: true, clipFailed: true }], speechPermitted: true });
    expect(plan).toEqual({ videoSound: 'none', narration: 'allowed', perLine: ['clip', 'speech', 'none'] });
  });

  it('narrates alongside a silent video, with the video muted', () => {
    const plan = planSceneAudio({ video: { audio: { trackMode: 'silent' } }, lines: [{ hasClip: true }, { hasClip: false }], speechPermitted: false });
    expect(plan).toEqual({ videoSound: 'none', narration: 'allowed', perLine: ['clip', 'none'] });
  });

  it('returns an empty plan for a scene with no lines', () => {
    expect(planSceneAudio({ video: undefined, lines: [], speechPermitted: true })).toEqual({ videoSound: 'none', narration: 'allowed', perLine: [] });
  });
});
