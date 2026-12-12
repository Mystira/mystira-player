import type { Step } from '../../engine/types';
import type { StepShot } from '../node-base';

/**
 * An invented staged scene for tests: three shots over four lines. Shot 2 starts at line 2, shot 3 has no `fromLine` (only
 * the child's "Next picture" reaches it) and shots 2 and 3 omit `layers`, so the node's layer shows. The hotspot question
 * is answered on the last shot. No answers are present. URLs use the reserved `assets.example` domain.
 */
export const stagedShots: StepShot[] = [
  { id: 'shot-gate', imageUrl: 'https://assets.example/shots/gate.png', alt: 'The gate of the old garden', layers: [{ id: 'mist', imageUrl: 'https://assets.example/shots/mist.png', alt: 'Low mist', left: 0, bottom: 0, width: 100 }] },
  { id: 'shot-path', imageUrl: 'https://assets.example/shots/path.png', alt: 'A path between the pumpkins', fromLine: 2 },
  { id: 'shot-patch', imageUrl: 'https://assets.example/shots/patch.png', alt: 'The pumpkin patch with three crooked signs' },
];

export const shotsStep: Step = {
  sessionId: 'session-shots',
  version: '1',
  ageGroupId: '6-9',
  players: [{ playerId: 'player-1', type: 'Guest', displayName: 'Pip' }],
  activePlayerId: 'player-1',
  presentation: { requires: ['stage.shots@1'] },
  node: {
    type: 'scene',
    id: 'scene-patch',
    title: 'The pumpkin patch',
    media: {
      imageUrl: 'https://assets.example/shots/poster.png', alt: 'The pumpkin patch',
      layers: [{ id: 'lantern', imageUrl: 'https://assets.example/shots/lantern.png', alt: 'A glowing lantern', left: 5, bottom: 5, width: 20 }],
      shots: stagedShots,
    },
    characters: [],
    speakers: [{ id: 'mira', name: 'Mira', colour: '#A9C0DC' }],
    lines: [
      { speakerId: 'mira', text: 'We reached the garden gate.' },
      { speakerId: 'mira', text: 'The path is quiet tonight.' },
      { speakerId: 'mira', text: 'Look, the pumpkins are in rows.' },
      { speakerId: 'mira', text: 'Each one has a sign.' },
    ],
    task: { text: 'Tap the sign that says Ripe.' },
    overlays: [],
    interaction: {
      type: 'hotspots',
      spots: [
        { id: 'sign-ripe', region: { shape: 'rect', x: 0.1, y: 0.4, w: 0.2, h: 0.2 }, label: 'Left sign' },
        { id: 'sign-green', region: { shape: 'rect', x: 0.4, y: 0.4, w: 0.2, h: 0.2 }, label: 'Middle sign' },
        { id: 'sign-big', region: { shape: 'rect', x: 0.7, y: 0.4, w: 0.2, h: 0.2 }, label: 'Right sign' },
      ],
    },
  },
};

/** The same shots as per-scene staging for `LocalEngine`, which cannot read them from YAML. */
export function shotsStaging(sceneId: string): { shots?: StepShot[] } {
  return sceneId === shotsStep.node.id ? { shots: stagedShots } : {};
}
