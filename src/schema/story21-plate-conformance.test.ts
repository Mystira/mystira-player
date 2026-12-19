import { describe, expect, it } from 'vitest';
import storyRelease from './fixtures/story21-release-plate-projection.synthetic.json';
import { checkStep } from './step';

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
  it('rejects the exact tagged Story plate snapshot on the current capability set', () => {
    // Do not remove or alias the Host requirement or inject a pretend capability.
    // Reconcile both contracts and prove the embedded route before changing this expectation.
    expect(checkStep(storyRelease.step)).toMatchObject({
      ok: false,
      reason: 'unsupported',
      sceneId: 'teach_a',
      missing: ['hotspots.picture-box@1'],
    });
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
