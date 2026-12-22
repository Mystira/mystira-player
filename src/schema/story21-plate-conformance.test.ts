import { describe, expect, it } from 'vitest';
import storyRelease from './fixtures/story21-release-plate-projection.synthetic.json';
import { checkStep, PICTURE_BOX_HOTSPOTS, PLAYER_CAPABILITIES } from './step';

// Independent Player-native picture fixture. This is not a transformed Story Release,
// and passing it must not be read as support for the Story projector's stricter capability.
const nativePicture = () => ({
  sessionId: 'native-picture-fixture',
  version: '1',
  ageGroupId: '6-9',
  players: [],
  node: {
    id: 'lake',
    type: 'scene',
    media: { imageUrl: '/synthetic/lake.png', alt: 'A bridge beside a willow' },
    characters: [],
    overlays: [],
    speakers: [],
    lines: [{ speakerId: 'narrator', text: 'Find a place to cross.' }],
    interaction: {
      type: 'hotspots',
      spots: [
        { id: 'bridge', label: 'Wooden bridge', region: { shape: 'rect', x: 0.2, y: 0.3, w: 0.3, h: 0.2 } },
        { id: 'willow', label: 'Willow tree', region: { shape: 'rect', x: 0.65, y: 0.15, w: 0.2, h: 0.35 } },
      ],
    },
  },
  presentation: { requires: ['stage.picture@1', 'stage.hotspots@1'] },
});

describe('Story 2.1 picture-choice handoff', () => {
  it('rejects the exact tagged Story plate snapshot on an older Player', () => {
    const olderPlayer = PLAYER_CAPABILITIES.filter((name) => name !== PICTURE_BOX_HOTSPOTS);
    expect(checkStep(storyRelease.step, olderPlayer)).toMatchObject({
      ok: false,
      reason: 'unsupported',
      sceneId: 'teach_a',
      missing: ['hotspots.picture-box@1'],
    });
  });

  it('accepts the exact tagged snapshot without suppressing the requirement, alt, or labels', () => {
    expect(checkStep(storyRelease.step)).toMatchObject({
      ok: true,
      step: {
        presentation: { requires: [PICTURE_BOX_HOTSPOTS] },
        node: { media: storyRelease.step.node.media, interaction: storyRelease.step.node.interaction },
      },
    });
  });

  it('rejects a missing picture, blank alt, staged shot, and automatic advance under the tag', () => {
    const step = storyRelease.step;
    for (const node of [
      { ...step.node, media: { alt: 'No picture' } },
      { ...step.node, media: { ...step.node.media, alt: ' ' } },
      { ...step.node, media: { ...step.node.media, shots: [{ id: 'replacement', imageUrl: '/synthetic/replacement.png', alt: 'Replacement' }] } },
      { ...step.node, autoAdvance: true },
    ]) {
      expect(checkStep({ ...step, node })).toMatchObject({ ok: false, reason: 'invalid' });
    }
  });

  it('keeps a separate accessible prompt when a displayed instruction accompanies it', () => {
    const step = storyRelease.step;
    const instruction = { ...step.node, task: { text: 'Choose an object.' }, accessiblePrompt: 'Use the named choices.' };
    expect(checkStep({ ...step, node: instruction })).toMatchObject({
      ok: true, step: { node: { accessiblePrompt: 'Use the named choices.' } },
    });
    expect(checkStep({ ...step, node: { ...instruction, task: undefined } })).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('preserves image alt, named targets, and picture-relative regions for a native Player Step', () => {
    const fixture = nativePicture();
    const result = checkStep(fixture);
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.step.node.media).toMatchObject(fixture.node.media);
    expect(result.step.node.interaction).toEqual(fixture.node.interaction);
    expect(result.step.presentation?.requires).toEqual(fixture.presentation.requires);
  });

  it('rejects out-of-picture targets and unnamed accessible choices', () => {
    const overflow = nativePicture();
    overflow.node.interaction.spots[0]!.region.x = 0.95;
    expect(checkStep(overflow)).toMatchObject({ ok: false, reason: 'invalid' });

    const unnamed = nativePicture();
    unnamed.node.interaction.spots[0]!.label = '  ';
    expect(checkStep(unnamed)).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe('Strict picture-box Count', () => {
  const fixture = () => {
    const picture = nativePicture();
    return { ...picture, presentation: { requires: [PICTURE_BOX_HOTSPOTS, 'interactions.count@1'] },
      node: { ...picture.node, task: { text: 'Count the marked objects.' },
        accessiblePrompt: 'Use the named objects.',
        interaction: { type: 'count', targets: picture.node.interaction.spots } } };
  };

  it('accepts the exact declared pair and preserves labelled rectangles', () => {
    const step = fixture();
    expect(checkStep(step)).toMatchObject({ ok: true, step: { presentation: step.presentation,
      node: { interaction: step.node.interaction, media: step.node.media } } });
  });

  it('rejects missing capability halves, the wrong interaction and unknown Count versions', () => {
    const step = fixture();
    for (const requires of [[PICTURE_BOX_HOTSPOTS], ['interactions.count@1']]) {
      expect(checkStep({ ...step, presentation: { requires } })).toMatchObject({ ok: false, reason: 'invalid' });
    }
    expect(checkStep({ ...step, node: nativePicture().node })).toMatchObject({ ok: false, reason: 'invalid' });
    expect(checkStep({ ...step, presentation: { requires: [PICTURE_BOX_HOTSPOTS, 'interactions.count@2'] } }))
      .toMatchObject({ ok: false, reason: 'unsupported', missing: ['interactions.count@2'] });
  });

  it('rejects missing alt and client-controlled progress in the strict contract', () => {
    const step = fixture();
    expect(checkStep({ ...step, node: { ...step.node, media: { ...step.node.media, alt: ' ' } } }))
      .toMatchObject({ ok: false, reason: 'invalid' });
    expect(checkStep({ ...step, node: { ...step.node, interaction: {
      ...step.node.interaction, local: { found: ['bridge'] },
    } } })).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('keeps standalone native Count accepted without using the strict contract', () => {
    const step = fixture();
    expect(checkStep({ ...step, presentation: { requires: ['stage.picture@1'] } })).toMatchObject({ ok: true });
  });
});
