import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import fireDoorYaml from '../../content/manor/fire-door.story.yaml?raw';
import { LocalEngine } from '../engine/local/LocalEngine';
import { StoryYamlSchema } from '../schema/story-yaml';
import type { Answer, Step } from '../engine/types';
import { stageMummysParty } from './mummysPartyStaging';
import { attachMummysPartyVoices } from './mummysPartyVoices';
import { applyMummysPartyAfrikaans, firstLessonSceneIds } from './mummysPartyAfrikaans';

const story = StoryYamlSchema.parse(parse(fireDoorYaml));

function correctAnswer(step: Step): Answer {
  const interaction = step.node.interaction;
  switch (interaction.type) {
    case 'continue': return { kind: 'continue' };
    case 'choices': return { kind: 'choice', choiceId: interaction.local?.correctId ?? interaction.options[0]!.id };
    case 'hotspots': return { kind: 'hotspot', hotspotId: interaction.local?.correctId ?? interaction.spots[0]!.id };
    case 'sequence': return { kind: 'sequence', itemIds: interaction.local?.order ?? interaction.items.map((item) => item.id) };
    case 'inspect': return { kind: 'inspect', partIds: interaction.local?.flagged ?? interaction.document.parts.slice(0, interaction.minMarks).map((part) => part.id) };
    default: throw new Error(`Unsupported demo interaction: ${interaction.type}`);
  }
}

describe("Mummy's Party draft", () => {
  it.each(['en', 'af'] as const)('attaches reusable %s guide audio to every first lesson instruction', (locale) => {
    const localized = locale === 'af' ? applyMummysPartyAfrikaans(structuredClone(story)) : structuredClone(story);
    const voiced = attachMummysPartyVoices(localized, locale);
    const lessonIds = firstLessonSceneIds(story);
    const instructions = voiced.scenes.filter((scene) => lessonIds.has(scene.id) && scene.task);
    expect(instructions).toHaveLength(8);
    for (const scene of instructions) {
      expect(scene.task?.audio).toMatch(new RegExp(`^assets/audio/${locale}/guide-`));
      expect(existsSync(resolve('public/mummys-party', scene.task!.audio!.replace('assets/', '')))).toBe(true);
    }
  });
  it('keeps painted-object targets inside the artwork and aligned with the later cast', () => {
    const textChoices = new Set(['zoe_s2_05', 'q1_find', 'q3_where', 'q3_verify']);
    for (const scene of story.scenes.filter((item) => item.objects?.length && !textChoices.has(item.id))) {
      for (const object of scene.objects ?? []) {
        const [x, y, width, height] = object.geometry?.bounds ?? [];
        expect(x, `${scene.id}/${object.id} x`).toBeGreaterThanOrEqual(0);
        expect(y, `${scene.id}/${object.id} y`).toBeGreaterThanOrEqual(0);
        expect(width, `${scene.id}/${object.id} width`).toBeGreaterThan(0);
        expect(height, `${scene.id}/${object.id} height`).toBeGreaterThan(0);
        expect(x! + width!, `${scene.id}/${object.id} right`).toBeLessThanOrEqual(1);
        expect(y! + height!, `${scene.id}/${object.id} bottom`).toBeLessThanOrEqual(1);
      }
    }
    const where = story.scenes.find((scene) => scene.id === 'q1_where')!;
    expect(where.objects?.find((object) => object.id === 'cat')?.geometry?.bounds?.[0]).toBeGreaterThan(.35);
    expect(where.objects?.find((object) => object.id === 'witch')?.geometry?.bounds?.[0]).toBeGreaterThan(.64);
    expect(where.objects?.find((object) => object.id === 'poster')?.geometry?.bounds?.[1]).toBeGreaterThan(.35);
    const backDoor = story.scenes.find((scene) => scene.id === 'spot_backdoor')!;
    const umbrella = backDoor.objects!.find((object) => object.id === 'brolly')!.geometry!.bounds!;
    const sofa = backDoor.objects!.find((object) => object.id === 'sofa')!.geometry!.bounds!;
    // The sofa now stands in front of the back door, so only the top of the umbrella stand shows above it. The two targets must not overlap.
    const overlaps = (a: number[], b: number[]) => a[0]! < b[0]! + b[2]! && b[0]! < a[0]! + a[2]! && a[1]! < b[1]! + b[3]! && b[1]! < a[1]! + a[3]!;
    expect(overlaps(sofa, umbrella)).toBe(false);
  });
  it('has real art, cast poses, and staged pieces for every authored scene', () => {
    const missing: string[] = [];
    const check = (sceneId: string, url: string) => {
      const relative = url.replace(/^assets\//, '').replace(/^\/mummys-party\//, '');
      const file = resolve('public/mummys-party', relative.endsWith('.mp4') && !relative.startsWith('videos/') ? `videos/${relative}` : relative);
      if (!existsSync(file)) missing.push(`${sceneId}: ${relative}`);
    };
    for (const scene of story.scenes) {
      if (scene.media.image) check(scene.id, scene.media.image);
      if (scene.media.video) check(scene.id, scene.media.video);
      const staging = stageMummysParty(scene);
      for (const layer of staging.layers ?? []) check(scene.id, layer.imageUrl);
      for (const member of scene.cast ?? []) {
        const character = story.characters.find((item) => item.id === member.character_id);
        if (!character?.image) { missing.push(`${scene.id}: character ${member.character_id}`); continue; }
        check(scene.id, staging.imageForCast?.(character.image, member.pose ?? undefined) ?? character.image);
      }
    }
    expect(missing).toEqual([]);
  });

  it('loads the two child paths from the supplied story', async () => {
    const engine = new LocalEngine(story, ['choices', 'hotspots', 'sequence', 'inspect']);
    expect((await engine.listProfiles()).map((profile) => profile.displayName)).toEqual(['Zoe', 'Max']);
    for (const profileId of ['demo_zoe', 'demo_max']) {
      const opening = await engine.startSession({ activityId: 'fire_door', players: [{ type: 'Profile', profileId }] });
      expect(opening.node.id).toBe('opening_video');
      const next = await engine.respond(opening.sessionId, { answerRequestId: `${profileId}-opening`, version: opening.version, nodeId: opening.node.id, answer: { kind: 'continue' } });
      expect(next.node.id).toBe(profileId === 'demo_zoe' ? 'spot_table' : 'max_s1_01');
      if (profileId === 'demo_zoe') {
        expect(next.node.interaction.type).toBe('hotspots');
        if (next.node.interaction.type !== 'hotspots') throw new Error('Expected hotspots');
        const correctId = next.node.interaction.local?.correctId;
        expect(correctId).toBeTruthy();
        const outcome = await engine.respond(next.sessionId, { answerRequestId: 'zoe-spot', version: next.version, nodeId: next.node.id, answer: { kind: 'hotspot', hotspotId: correctId! } });
        expect(outcome.node.id).toBe('spot_table_after');
      }
    }
  });

  it.each(['demo_zoe', 'demo_max'])('reaches the end of %s’s lesson path', async (profileId) => {
    const engine = new LocalEngine(story, ['choices', 'hotspots', 'sequence', 'inspect']);
    let step = await engine.startSession({ activityId: 'fire_door', players: [{ type: 'Profile', profileId }] });
    const visited: string[] = [];
    for (let i = 0; i < 80 && step.node.id !== 'story-end'; i++) {
      visited.push(step.node.id);
      step = await engine.respond(step.sessionId, { answerRequestId: `${profileId}-${i}`, version: step.version, nodeId: step.node.id, answer: correctAnswer(step) });
    }
    expect(step.node.id).toBe('story-end');
    expect(visited).toContain('closing_video');
  });

  it('stages the video-informed party and garden props with matching ghost glow', () => {
    const spot = story.scenes.find((scene) => scene.id === 'spot_table')!;
    const closing = story.scenes.find((scene) => scene.id === 'result')!;
    const party = stageMummysParty(spot);
    const garden = stageMummysParty(closing);
    expect(party.layers?.some((layer) => layer.id === 'ghost-glow' && layer.imageUrl.endsWith('ghost-pointing-glow.svg'))).toBe(true);
    // Hazard state: the mummy has turned the sofa across the back door, clear of the painted armchair.
    expect(party.layers?.find((layer) => layer.id === 'sofa')).toMatchObject({ left: 82.3, imageUrl: expect.stringMatching(/pieces\/sofa-turned\.png$/) });
    expect(party.layers?.find((layer) => layer.id === 'pumpkin-lantern')?.left).toBe(35.4);
    expect(spot.objects?.find((object) => object.id === 'lantern')?.geometry?.bounds?.[0]).toBe(0.353);
    expect(garden.layers?.find((layer) => layer.id === 'fire-engine')?.left).toBe(5);
    expect(party.imageForCast?.('/mummys-party/characters/ghost.png', 'worried')).toBe('/mummys-party/poses/ghost/ghost-worried.png');
    // At the party table the ghost stands in the right slot, clear of the table's tap targets, and points back at them.
    expect(party.layers?.find((layer) => layer.id === 'ghost-glow')?.left).toBe(64.5);
    for (const object of spot.objects ?? []) expect((object.geometry!.bounds![0]! + object.geometry!.bounds![2]!) * 100, object.id).toBeLessThanOrEqual(64.5);
    const smoky = stageMummysParty(story.scenes.find((scene) => scene.id === 'zoe_s3_08')!);
    expect(smoky.layers?.find((layer) => layer.id === 'smoke-ceiling')?.overlay).toBe(true);
    const shop = stageMummysParty(story.scenes.find((scene) => scene.id === 'q3')!);
    expect(shop.layers?.some((layer) => layer.id === 'smoke-alarm')).toBe(false);
    expect(shop.layers?.find((layer) => layer.id === 'fire-poster')).toMatchObject({ left: 7.4, imageUrl: expect.stringMatching(/pieces\/fire-poster-rules\.png$/) });
    expect(stageMummysParty(story.scenes.find((scene) => scene.id === 'q1_find')!).layers?.find((layer) => layer.id === 'fire-poster')?.width).toBe(19);
    expect(stageMummysParty(story.scenes.find((scene) => scene.id === 'max_s1_02_after')!).layers?.find((layer) => layer.id === 'paper-bats')?.left).toBe(14);
    // Safe state: the sofa is back in front of the fireplace.
    expect(stageMummysParty(story.scenes.find((scene) => scene.id === 'zoe_s1_02')!).layers?.find((layer) => layer.id === 'sofa')).toMatchObject({ left: 50.2, bottom: 21.7, width: 21.3, imageUrl: expect.stringMatching(/pieces\/sofa\.png$/) });
  });

  it.each(['spot_table', 'spot_table_after', 'spot_corner', 'spot_corner_after', 'spot_backdoor', 'spot_backdoor_after', 'spot_lights', 'spot_lights_after'])('keeps the ghost clear of the sweets, the cookies, the plugs and the tap targets in %s', (sceneId) => {
    // The ghost's whole character box (27% x 65%, 1% from the bottom, at its slot), which is larger than the figure.
    const scene = story.scenes.find((item) => item.id === sceneId)!;
    const staged = stageMummysParty(scene).layers ?? [];
    const glow = staged.find((layer) => layer.id === 'ghost-glow');
    expect(glow, 'ghost on stage').toBeDefined();
    const ghost = [glow!.left / 100, 1 - (glow!.bottom + glow!.height!) / 100, glow!.width / 100, glow!.height! / 100];
    const overlaps = (a: number[], b: number[]) => a[0]! < b[0]! + b[2]! && b[0]! < a[0]! + a[2]! && a[1]! < b[1]! + b[3]! && b[1]! < a[1]! + a[3]!;
    const table = story.scenes.find((item) => item.id === 'spot_table')!.objects!;
    const socket = story.scenes.find((item) => item.id === 'spot_lights')!.objects!.find((object) => object.id === 'socket')!.geometry!.bounds!;
    // The plugs piece: its staged left and width, on the socket's row of the wall.
    const plugs = staged.find((layer) => /pieces\/plugs-/.test(layer.imageUrl));
    expect(plugs, 'plugs on stage').toBeDefined();
    const keepVisible: [string, number[]][] = [
      ...table.filter((object) => object.id === 'sweets' || object.id === 'cookies').map((object): [string, number[]] => [object.id, object.geometry!.bounds!]),
      ['socket', socket],
      ['plugs', [plugs!.left / 100, socket[1]!, plugs!.width / 100, socket[3]!]],
      // The rug runs across most of the floor (x 0.23 to 0.78), so every slot's box overlaps it; its tap target
      // is rendered after the characters and stays on top, so it is left out of this box check.
      ...(scene.objects ?? []).filter((object) => object.id !== 'rug').map((object): [string, number[]] => [object.id, object.geometry!.bounds!]),
    ];
    for (const [id, bounds] of keepVisible) expect(overlaps(ghost, bounds), `${sceneId}: ghost over ${id}`).toBe(false);
  });

  it('completes the separate assessment with all three first answers correct', async () => {
    const engine = new LocalEngine(story, ['choices', 'hotspots', 'sequence', 'inspect']);
    let step = await engine.startSession({ activityId: 'fire_door', players: [{ type: 'Profile', profileId: 'demo_zoe' }], startNodeId: 'assessment' });
    expect(step.node.id).toBe('assessment_intro');
    step = await engine.respond(step.sessionId, { answerRequestId: 'assessment-intro', version: step.version, nodeId: step.node.id, answer: { kind: 'continue' } });
    expect(step.node.id).toBe('q1');
    for (const question of story.lesson!.checks!.flatMap((check) => check.questions)) {
      expect(step.node.id).toBe(question.scene);
      step = await engine.respond(step.sessionId, { answerRequestId: `assessment-${question.id}`, version: step.version, nodeId: step.node.id, answer: { kind: 'choice', choiceId: question.answer.branch! } });
    }
    expect(step.node.id).toBe('result');
    expect(step.node.type).toBe('result');
  });
});
